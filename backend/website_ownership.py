"""Workspace-bound proof of exact DNS host control. Never connect to the website."""
import asyncio
import ipaddress
import os
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser
from uuid import UUID

import dns.asyncresolver
import dns.exception
import dns.resolver
import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict

from intelligence.nexops.seo import crawler, net
from intelligence.nexops.store import current_org


class VerifyWebsite(BaseModel):
    model_config = ConfigDict(extra="forbid")
    workspace: UUID
    asset: UUID


async def prove(domain, nonce):
    if not re.fullmatch(r"(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}", domain):
        return False
    async def records(host, kind):
        try:
            return await dns.asyncresolver.resolve(host + ".", kind, search=False, lifetime=4)
        except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
            return []
    txt = await records("_nexopsflow." + domain, "TXT")
    expected = ("nexopsflow-verification=" + str(nonce)).encode("ascii")
    if not any(b"".join(record.strings) == expected for record in txt):
        return False
    v4, v6 = await asyncio.gather(records(domain, "A"), records(domain, "AAAA"))
    addresses = [ipaddress.ip_address(row.address) for row in (*v4, *v6)]
    return bool(addresses) and all(ip.is_global and not ip.is_multicast for ip in addresses)


def service():
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + key
    return httpx.AsyncClient(base_url=os.environ["SUPABASE_URL"], headers=headers, timeout=5, trust_env=False)


async def verify(cmd, actor):
    payload = {"actor": actor, "space": str(cmd.workspace), "asset": str(cmd.asset)}
    async with service() as client:
        async def step():
            r = await client.post("/rest/v1/rpc/verify_website_step", json=payload)
            if r.status_code != 200:
                raise HTTPException(503)
            rows = r.json()
            if not rows:
                raise HTTPException(429 if "proof" not in payload else 409)
            return rows[0]
        row = await step()
        if not await prove(row["hostname"], row["nonce"]):
            raise HTTPException(422, "TXT proof missing or domain has no exclusively public addresses")
        payload["proof"] = row["nonce"]
        await step()
        return {"verified": True}


async def verified_host(workspace, *, asset=None, domain=None):
    params = {"workspace_id": "eq." + str(UUID(str(workspace))),
              "verified_until": "gt." + datetime.now(timezone.utc).isoformat(), "select": "domain"}
    if asset:
        params["id"] = "eq." + str(asset)
    elif domain and re.fullmatch(r"[a-z0-9.-]+", domain):
        params["domain"] = "eq." + domain
    else:
        raise HTTPException(403)
    async with service() as client:
        r = await client.get("/rest/v1/website_assets", params=params)
        if r.status_code != 200:
            raise HTTPException(503)
        rows = r.json()
        if len(rows) != 1:
            raise HTTPException(403)
        return rows[0]["domain"]


async def verified_host_in_scope(scope, domain):
    """Resolve an owned host when a worker context is either a workspace or org id."""
    if not re.fullmatch(r"[a-z0-9.-]{1,240}", domain):
        raise HTTPException(403)
    async with service() as client:
        r = await client.post("/rest/v1/rpc/verified_website_host",
                              json={"tenant_scope": str(UUID(str(scope))), "hostname": domain})
        if r.status_code != 200:
            raise HTTPException(503)
        host = r.json()
        if not isinstance(host, str) or host != domain:
            raise HTTPException(403)
        return host


async def owned_crawl(url, **kwargs):
    """Recheck ownership at execution time for the already-existing hosted engine."""
    try:
        host = await verified_host_in_scope(current_org(), urlsplit(url).hostname)
    except HTTPException as exc:
        if exc.status_code == 403:
            raise PermissionError("Renew website ownership before retrying") from None
        raise
    if os.getenv("NEXOPS_ALLOW_PRIVATE") == "1" or os.getenv("NEXOPS_PROXY") == "1":
        raise PermissionError("Unsafe network configuration")
    rules = RobotFileParser()
    robots_url = f"https://{host}/robots.txt"
    def check(destination):
        parsed = urlsplit(destination)
        if parsed.scheme != "https" or parsed.netloc != host:
            raise PermissionError("Outside verified host")
        if not rules.can_fetch(net.UA, destination):
            raise PermissionError("Blocked by robots.txt")
    robots = await net.fetch(robots_url, max_redirects=0)
    if robots.status not in (200, 404, 410) or robots.truncated:
        raise RuntimeError("Cannot establish crawler permissions")
    rules.parse(robots.text.splitlines() if robots.status == 200 else [])
    rate = rules.request_rate(net.UA)
    interval = max(0.35, rules.crawl_delay(net.UA) or 0, rate.seconds / max(rate.requests, 1) if rate else 0)
    lock = asyncio.Lock()
    stopped = False
    cache = {}
    async def fetch(destination, **options):
        nonlocal stopped
        if destination == robots_url:
            return robots
        async with lock:
            if stopped:
                raise PermissionError("Crawl paused")
            if destination not in cache:
                await asyncio.sleep(interval)
                response = await net.fetch(destination, validate_url=check, **options)
                if response.status in (429, 503) or response.truncated:
                    stopped = True
                    raise RuntimeError("Site rate-limited or response truncated")
                cache[destination] = response
            return cache[destination]
    result = await crawler.crawl(url, fetcher=fetch, delay=0, render="never", **kwargs)
    if stopped:
        raise PermissionError("Site rate-limited or response truncated. Retry later.")
    return result
