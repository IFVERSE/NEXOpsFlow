"""SSRF-safe fetcher: public addresses only, every redirect hop re-checked, connection pinned
to the validated IP, bounded size."""
from __future__ import annotations
import asyncio, ipaddress, os, socket, time
import inspect
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlsplit, urlunsplit
import httpx

UA = "NEXOpsFlowBot/4.0"

@dataclass
class Page:
    url: str
    status: int
    text: str = ""
    headers: dict = field(default_factory=dict)
    chain: list = field(default_factory=list)
    ms: int = 0
    truncated: bool = False
    body: bytes = b""

async def _resolve(host: str, port: int) -> str:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    ips = [i[4][0] for i in infos]
    if os.getenv("NEXOPS_ALLOW_PRIVATE") != "1":     # tests / local sites only
        if not ips or any(not ip.is_global or ip.is_multicast for ip in map(ipaddress.ip_address, ips)):
            raise PermissionError(f"refusing to fetch a non-public address for {host}")
    return ips[0]

async def fetch(url: str, max_bytes: int = 2_000_000, max_redirects: int = 5, *, validate_url=None) -> Page:
    chain, start = [], time.monotonic()
    async with httpx.AsyncClient(timeout=15, follow_redirects=False, trust_env=os.getenv("NEXOPS_PROXY") == "1") as c:
        for _ in range(max_redirects + 1):
            if validate_url:
                verdict = validate_url(url)
                if inspect.isawaitable(verdict):
                    await verdict
            p = urlsplit(url)
            if p.scheme not in ("http", "https") or not p.hostname or p.username:
                raise PermissionError(f"unsupported URL: {url}")
            port = p.port or (443 if p.scheme == "https" else 80)
            ip = await _resolve(p.hostname, port)
            netloc = f"[{ip}]:{port}" if ":" in ip else f"{ip}:{port}"
            req = c.build_request("GET", urlunsplit((p.scheme, netloc, p.path or "/", p.query, "")),
                                  headers={"Host": p.netloc, "User-Agent": UA},
                                  extensions={"sni_hostname": p.hostname})
            r = await c.send(req, stream=True)
            try:
                if r.is_redirect and "location" in r.headers:
                    chain.append([url, r.status_code])
                    url = urljoin(url, r.headers["location"])
                    continue
                body = b""
                async for chunk in r.aiter_bytes():
                    body += chunk
                    if len(body) > max_bytes:
                        break
                return Page(url, r.status_code, body[:max_bytes].decode(r.encoding or "utf-8", "replace"),
                            dict(r.headers), chain, int((time.monotonic() - start) * 1000), len(body) > max_bytes,
                            body[:max_bytes])
            finally:
                await r.aclose()
    return Page(url, 310, chain=chain)
