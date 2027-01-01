"""Durable, isolated anonymous scan queue backed by private nexops tables."""
from __future__ import annotations

import asyncio
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import secrets
import time
from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

import httpx
import psycopg
from psycopg.types.json import Jsonb
from fastapi import APIRouter, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from intelligence.nexops.seo.public_scan import SCAN_TIMEOUT_SECONDS, normalize_target
from intelligence.nexops.seo.public_tools import PublicToolContext, route_tools, run_tools
from worker_config import DatabaseConfigurationError, database_url

router = APIRouter(prefix="/api/public/v1/scans", tags=["public scans"])
RESULT_TTL_HOURS = 24
CACHE_TTL_MINUTES = 30
POLL_WAIT_SECONDS = 20


def _positive_limit(name: str, default: int, maximum: int = 100_000) -> int:
    try:
        value = int(os.getenv(name, str(default)))
    except (TypeError, ValueError):
        return default
    return value if 1 <= value <= maximum else default


def _challenge_enabled() -> bool:
    return os.getenv("PUBLIC_SCAN_CHALLENGE", "0").strip() == "1"


class ScanRequest(BaseModel):
    url: str = Field(min_length=1, max_length=2048)
    request_id: UUID
    turnstile_token: str | None = Field(default=None, max_length=2048)
    pow_challenge: str | None = Field(default=None, max_length=512)
    pow_nonce: int | None = Field(default=None, ge=0, le=2**31 - 1)
    intent: Literal["Audit my site", "Check speed", "Fix my SEO files", "Find content gaps",
                    "Check AI crawler access", "Import keywords", "Custom request"] = "Audit my site"
    request_text: str = Field(default="", max_length=2000)
    tool_ids: list[Literal["audit", "speed", "seo_files", "content_gap", "ai_access", "keywords"]] | None = Field(default=None, max_length=6)
    competitor_urls: list[str] = Field(default_factory=list, max_length=5)
    keyword_csv: str = Field(default="", max_length=60_000)
    skip_competitors: bool = False

    @field_validator("keyword_csv")
    @classmethod
    def keyword_csv_byte_limit(cls, value: str) -> str:
        if len(value.encode("utf-8")) > 60_000:
            raise ValueError("Keyword CSV must be 60 KB or smaller when encoded as UTF-8.")
        return value


class ApproveRequest(BaseModel):
    fix_ids: list[str] = Field(default_factory=list, max_length=100)


def _approved_fix_package(tool_runs: list[dict], fix_ids: list[str]) -> tuple[list[dict], str, dict]:
    if len(fix_ids) != len(set(fix_ids)):
        raise HTTPException(422, "Choose each fix at most once.")
    seo_run = next((item for item in tool_runs if item.get("id") == "seo_files"), None)
    available = (seo_run or {}).get("data", {}).get("proposed_fixes", [])
    by_id = {item.get("id"): item for item in available if isinstance(item, dict) and item.get("id")}
    if set(fix_ids) - set(by_id):
        raise HTTPException(422, "One or more fixes were not proposed by this scan.")
    approved = [{key: by_id[fix_id][key] for key in ("id", "code", "target", "before", "after", "reason")}
                for fix_id in fix_ids]
    package = {"schema_version": 1, "approved_fixes": approved}
    canonical = json.dumps(package, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    digest = hashlib.sha256(canonical).hexdigest()
    return approved, digest, {**package, "sha256": digest}


def _approve_scan(token_hash: str, fix_ids: list[str]) -> dict:
    with _db() as db:
        with db.transaction():
            row = db.execute("select status,tool_runs,files from nexops.public_scans where token_hash=%s and expires_at>now() for update",
                             (token_hash,)).fetchone()
            if not row:
                raise HTTPException(404, "Scan not found or expired.")
            if row[0] != "succeeded":
                raise HTTPException(409, "Wait for this scan to finish before approving fixes.")
            approved, digest, artifact = _approved_fix_package(row[1] or [], fix_ids)
            files = row[2] or {}
            files["approved-fixes.json"] = ["application/json", json.dumps(artifact, ensure_ascii=False, indent=2) + "\n"]
            db.execute("update nexops.public_scans set approved_fixes=%s,package_sha256=%s,workflow_step='deliver',files=%s,updated_at=now() where token_hash=%s",
                       (Jsonb(approved), digest, Jsonb(files), token_hash))
            return {"approved_fixes": approved, "sha256": digest, "file": "approved-fixes.json"}


def _db():
    """Use the same validated, normalized PostgreSQL URI as the queue workers."""
    return psycopg.connect(database_url(), autocommit=True)


def _hash(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def _scan_token(ip_hash: str, request_id: str) -> str:
    secret = os.getenv("NEXOPS_ANALYSIS_KEY", "")
    if len(secret) < 32:
        raise HTTPException(503, "The scan service is not configured yet.")
    return hmac.new(secret.encode(), f"public-scan:{ip_hash}:{request_id}".encode(), hashlib.sha256).hexdigest()


def _client_ip(request: Request) -> str:
    secret = os.getenv("NEXOPS_ANALYSIS_KEY", "")
    claimed_ip = request.headers.get("x-nexops-client-ip", "")
    timestamp = request.headers.get("x-nexops-client-ip-timestamp", "")
    signature = request.headers.get("x-nexops-client-ip-signature", "")
    if len(secret) >= 32 and claimed_ip and timestamp and signature:
        try:
            address = ipaddress.ip_address(claimed_ip)
            issued = int(timestamp)
            payload = f"{issued}\n{address.compressed}"
            expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
            if abs(int(time.time()) - issued) <= 60 and hmac.compare_digest(signature, expected):
                return address.compressed
        except (ValueError, TypeError):
            pass
    # Never trust X-Forwarded-For from the Render request. Without the shared
    # secret it can contain proxy addresses or caller-supplied values.
    try:
        return ipaddress.ip_address(request.client.host).compressed if request.client else "unknown"
    except ValueError:
        return "unknown"


def client_ip(request: Request) -> str:
    """Return a verified client address when the trusted frontend signs it."""
    return _client_ip(request)


async def _verify_turnstile(token: str, ip: str):
    secret = os.getenv("NEXOPS_TURNSTILE_SECRET_KEY")
    if not secret:
        raise HTTPException(503, "Anonymous scans are not enabled until Turnstile is configured.")
    try:
        async with httpx.AsyncClient(timeout=8, trust_env=False) as client:
            response = await client.post("https://challenges.cloudflare.com/turnstile/v0/siteverify",
                data={"secret": secret, "response": token, "remoteip": ip})
        if response.status_code != 200 or response.json().get("success") is not True:
            raise HTTPException(403, "Complete the security check and try again.")
    except httpx.HTTPError:
        raise HTTPException(503, "The security check is temporarily unavailable.") from None


POW_DIFFICULTY_BITS = 16
POW_TTL_SECONDS = 300


def _pow_secret() -> bytes:
    secret = os.getenv("NEXOPS_ANALYSIS_KEY", "")
    if len(secret) < 32:
        raise HTTPException(503, "Anonymous scan protection is not configured.")
    return secret.encode()


def _public_scan_token(request_id: str, ip: str) -> str:
    """Return the same opaque bearer token for safe retries of one IP-bound request."""
    message = f"public-scan:{_hash(ip)}:{request_id}".encode()
    return hmac.new(_pow_secret(), message, hashlib.sha256).hexdigest()


def _existing_request(token_hash: str, url: str, ip_hash: str):
    with _db() as db:
        row = db.execute("select target_url,client_ip_hash,status from nexops.public_scans "
                         "where token_hash=%s and expires_at>now()", (token_hash,)).fetchone()
    if not row:
        return None
    if row[0] != url or not hmac.compare_digest(row[1], ip_hash):
        raise HTTPException(409, "This request identifier has already been used. Start a new scan.")
    return row[2]


def _issue_pow_challenge(ip: str) -> str:
    issued = str(int(time.time()))
    payload = f"{issued}.{secrets.token_urlsafe(18)}.{_hash(ip)}"
    signature = hmac.new(_pow_secret(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}.{signature}"


def _verify_pow(challenge: str | None, nonce: int | None, ip: str):
    if not challenge or nonce is None:
        raise HTTPException(403, "Complete the security check and try again.")
    try:
        issued_text, random_part, ip_digest, signature = challenge.split(".", 3)
        issued = int(issued_text)
    except (ValueError, TypeError):
        raise HTTPException(403, "The security check expired. Try again.") from None
    payload = f"{issued_text}.{random_part}.{ip_digest}"
    expected = hmac.new(_pow_secret(), payload.encode(), hashlib.sha256).hexdigest()
    now = int(time.time())
    if not hmac.compare_digest(signature, expected) or not hmac.compare_digest(ip_digest, _hash(ip)):
        raise HTTPException(403, "The security check was rejected. Try again.")
    if issued > now + 5 or now - issued > POW_TTL_SECONDS:
        raise HTTPException(403, "The security check expired. Try again.")
    digest = hashlib.sha256(f"{challenge}:{nonce}".encode()).digest()
    if digest[0] != 0 or digest[1] != 0:
        raise HTTPException(403, "The security check was incomplete. Try again.")


@router.get("/challenge")
async def scan_challenge(request: Request):
    if not _challenge_enabled():
        return {"mode": "off"}
    if os.getenv("NEXOPS_TURNSTILE_SECRET_KEY"):
        return {"mode": "turnstile", "difficulty_bits": 0}
    ip = _client_ip(request)
    try:
        challenge = _issue_pow_challenge(ip)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Anonymous scan protection is not configured.") from None
    return {"mode": "proof-of-work", "challenge": challenge, "difficulty_bits": POW_DIFFICULTY_BITS,
            "expires_in_seconds": POW_TTL_SECONDS}


def _create_scan(url: str, host: str, ip_hash: str, token_hash: str, intent: str, request_id: str,
                 request_text: str, tool_ids: list[str], competitor_urls: list[str], keyword_csv: str, skip_competitors: bool):
    # Private user imports must never reuse another scan's cached result.
    requested_inputs = {"competitor_urls": competitor_urls, "keyword_csv": keyword_csv,
                        "skip_competitors": skip_competitors}
    private_inputs = bool(keyword_csv or competitor_urls or skip_competitors)
    selected = Jsonb(tool_ids)
    with _db() as db:
        with db.transaction():
            db.execute("select pg_advisory_xact_lock(hashtextextended(%s,0))", ("public-scan-request:" + ip_hash + ":" + request_id,))
            existing = db.execute("select token_hash,target_url,intent,status,selected_tools,request_text,tool_inputs from nexops.public_scans "
                "where client_ip_hash=%s and request_id=%s", (ip_hash, request_id)).fetchone()
            if existing:
                if (existing[1] != url or existing[2] != intent or existing[4] != tool_ids
                        or existing[5] != request_text or existing[6] != requested_inputs):
                    raise HTTPException(409, "This scan request was already submitted with different details.")
                return {"status": existing[3], "cached": existing[3] == "succeeded", "token_hash": existing[0]}
            db.execute("select pg_advisory_xact_lock(hashtextextended(%s,0))", ("public-scan-ip:" + ip_hash,))
            db.execute("select pg_advisory_xact_lock(hashtextextended(%s,0))", ("public-scan-domain:" + host,))
            cached = None if private_inputs else db.execute("select result,files,tool_runs from nexops.public_scans where target_url=%s and selected_tools=%s "
                "and status='succeeded' and updated_at>now()-(%s * interval '1 minute') "
                "order by updated_at desc limit 1", (url, selected, CACHE_TTL_MINUTES)).fetchone()
            if cached:
                row = db.execute("insert into nexops.public_scans(token_hash,target_url,domain,client_ip_hash,intent,status,result,files,tool_runs,selected_tools,request_text,steps,counts_toward_daily,request_id) "
                    "values(%s,%s,%s,%s,%s,'succeeded',%s,%s,%s,%s,%s,%s,false,%s) returning created_at",
                    (token_hash,url,host,ip_hash,intent,Jsonb(cached[0]) if cached[0] is not None else None,
                     Jsonb(cached[1] or {}),Jsonb(cached[2] or []),selected,request_text,
                     Jsonb([{"id":"cached","label":"Reused a recent scan with the same tools","status":"succeeded"}]),request_id)).fetchone()
                return {"status":"succeeded","cached":True,"created_at":row[0],"token_hash":token_hash}
            per_ip_limit = _positive_limit("PUBLIC_SCAN_PER_IP_HOURLY_LIMIT", 3)
            recent = db.execute("select count(*) from nexops.public_scans where client_ip_hash=%s and counts_toward_daily and created_at>now()-interval '1 hour'", (ip_hash,)).fetchone()[0]
            if recent >= per_ip_limit:
                raise HTTPException(429, "Scan limit reached. Try again later.", headers={"Retry-After":"3600"})
            db.execute("select pg_advisory_xact_lock(hashtextextended('public-scan-global-daily',0))")
            daily = db.execute("select count(*) from nexops.public_scans where counts_toward_daily and created_at>=date_trunc('day',now())").fetchone()[0]
            if daily >= _positive_limit("PUBLIC_SCAN_GLOBAL_DAILY_LIMIT", 250):
                raise HTTPException(429, "The daily scan limit has been reached. Try again tomorrow.", headers={"Retry-After":"3600"})
            active = db.execute("select count(*) from nexops.public_scans where domain=%s and status in ('queued','running')", (host,)).fetchone()[0]
            if active >= _positive_limit("PUBLIC_SCAN_DOMAIN_CONCURRENCY", 1, 100):
                raise HTTPException(409, "A scan for this website is already in progress.")
            db.execute("insert into nexops.public_scans(token_hash,target_url,domain,client_ip_hash,intent,request_text,selected_tools,tool_inputs,status,steps,request_id) "
                "values(%s,%s,%s,%s,%s,%s,%s,%s,'queued',%s,%s)",
                (token_hash,url,host,ip_hash,intent,request_text,selected,Jsonb({"competitor_urls":competitor_urls,"keyword_csv":keyword_csv,"skip_competitors":skip_competitors}),Jsonb([{"id":"queued","label":"Waiting for the free scan worker","status":"queued"}]),request_id))
            return {"status":"queued","cached":False,"created_at":datetime.now(timezone.utc),"token_hash":token_hash}


def _get_scan(token_hash: str):
    with _db() as db:
        row = db.execute("select status,steps,result,files,created_at,expires_at,tool_runs,selected_tools,workflow_step,approved_fixes,package_sha256 from nexops.public_scans "
                         "where token_hash=%s and expires_at>now()", (token_hash,)).fetchone()
    if not row:
        return None
    status, steps, result, files, created, expires, tool_runs, selected_tools, workflow_step, approved_fixes, package_sha256 = row
    return {"status":status,"steps":steps or [],"result":result,"files":files or {},"tool_runs":tool_runs or [],"selected_tools":selected_tools or [],"workflow_step":workflow_step,"approved_fixes":approved_fixes or [],"package_sha256":package_sha256,"created_at":created,"expires_at":expires}


def _progress(token_hash: str, step: str, status: str, reason: str):
    with _db() as db:
        event = Jsonb([{"id":step,"label":reason,"status":status,"reason":reason,"recorded_at":datetime.now(timezone.utc).isoformat()}])
        db.execute("update nexops.public_scans set steps=steps||%s,tool_runs=case when %s='running' then tool_runs else tool_runs||%s end,updated_at=now() where token_hash=%s and status='running'",
                   (event, status, Jsonb([{"id":step,"status":status,"reason":reason}]), token_hash))


def _claim_scan():
    with _db() as db:
        with db.transaction():
            row = db.execute("select token_hash,target_url,intent,request_text,selected_tools,tool_inputs from nexops.public_scans where status='queued' "
                "order by created_at limit 1 for update skip locked").fetchone()
            if not row:
                db.execute("delete from nexops.public_scans where expires_at<now()")
                return None
            db.execute("update nexops.public_scans set status='running',workflow_step='scan',updated_at=now(),steps=%s where token_hash=%s",
                (Jsonb([{"id":"running","label":"Scan started","status":"running"}]),row[0]))
            return row


def _finish_scan(token_hash: str, status: str, result=None, files=None, tool_runs=None):
    with _db() as db:
        db.execute("update nexops.public_scans set status=%s,workflow_step=case when %s='succeeded' then 'findings' else workflow_step end,result=%s,files=%s,tool_runs=%s,updated_at=now(),expires_at=now()+(%s * interval '1 hour') "
                   "where token_hash=%s and status='running'",
                   (status,status,Jsonb(result) if result is not None else None,Jsonb(files or {}),Jsonb(tool_runs or []),RESULT_TTL_HOURS,token_hash))


@router.post("")
async def create_scan(body: ScanRequest, request: Request):
    try:
        url, host = normalize_target(body.url)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    ip = _client_ip(request)
    if _challenge_enabled():
        if os.getenv("NEXOPS_TURNSTILE_SECRET_KEY"):
            await _verify_turnstile(body.turnstile_token or "", ip)
        else:
            _verify_pow(body.pow_challenge, body.pow_nonce, ip)
    request_id = str(body.request_id)
    ip_hash = _hash(ip)
    token = _scan_token(ip_hash, request_id)
    token_hash = _hash(token)
    try:
        selected = route_tools(body.request_text, body.intent, body.tool_ids)
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
    try:
        created = await asyncio.to_thread(_create_scan,url,host,ip_hash,token_hash,body.intent,request_id,
            body.request_text, selected, body.competitor_urls, body.keyword_csv, body.skip_competitors)
    except HTTPException:
        raise
    except Exception as error:
        reason = str(error).splitlines()[0][:160]
        logging.warning("public scan create error (%s, sqlstate=%s, reason=%s)", type(error).__name__, getattr(error, "sqlstate", None), reason)
        raise HTTPException(503,"The scan queue is warming up. Try again shortly.") from None
    return Response(content=json.dumps({"token":token,"status":created["status"],"cached":created["cached"]}),
                    media_type="application/json",status_code=202 if created["status"] in ("queued", "running") else 200,
                    headers={"Cache-Control":"no-store"})


@router.get("/{token}")
async def get_scan(token: str):
    if not 40 <= len(token) <= 100:
        raise HTTPException(404,"Scan not found or expired.")
    try:
        scan = await asyncio.to_thread(_get_scan,_hash(token))
    except Exception:
        raise HTTPException(503,"Scan status is temporarily unavailable.") from None
    if not scan:
        raise HTTPException(404,"Scan not found or expired.")
    output = {key:scan[key] for key in ("status","steps","created_at","expires_at")}
    output["tools"] = scan["tool_runs"]
    output["selected_tools"] = scan["selected_tools"]
    output["workflow_step"] = scan.get("workflow_step", "request")
    output["approved_fixes"] = scan.get("approved_fixes", [])
    output["package_sha256"] = scan.get("package_sha256")
    if scan["status"] == "succeeded":
        output["result"] = scan["result"]
        output["files"] = [{"name":name,"content_type":value[0]} for name,value in scan["files"].items()]
    if scan["status"] == "failed":
        output["error"] = "This scan could not finish. Please retry; no files were generated."
    return output


@router.post("/{token}/approve")
async def approve_scan(token: str, body: ApproveRequest):
    if not 40 <= len(token) <= 100:
        raise HTTPException(404, "Scan not found or expired.")
    try:
        return await asyncio.to_thread(_approve_scan, _hash(token), body.fix_ids)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Could not record the selected fixes. Try again shortly.") from None


@router.get("/{token}/events")
async def scan_events(token: str):
    if not 40 <= len(token) <= 100:
        raise HTTPException(404,"Scan not found or expired.")
    token_hash = _hash(token)
    async def stream():
        last = None
        deadline = time.monotonic() + POLL_WAIT_SECONDS
        while time.monotonic() < deadline:
            try:
                scan = await asyncio.to_thread(_get_scan,token_hash)
            except Exception:
                yield "event: error\ndata: {}\n\n"
                return
            if not scan:
                yield "event: expired\ndata: {}\n\n"
                return
            payload = json.dumps({"status":scan["status"],"steps":scan["steps"]},separators=(",",":"))
            if payload != last:
                yield f"event: progress\ndata: {payload}\n\n"
                last = payload
            if scan["status"] in ("succeeded","failed"):
                return
            await asyncio.sleep(1.2)
        yield "event: timeout\ndata: {}\n\n"
    return StreamingResponse(stream(),media_type="text/event-stream",headers={"Cache-Control":"no-cache","X-Accel-Buffering":"no"})


@router.get("/{token}/files/{filename}")
async def download_scan_file(token: str, filename: str):
    if not 40 <= len(token) <= 100 or "/" in filename or "\\" in filename or filename.startswith("."):
        raise HTTPException(404,"File not found.")
    try:
        scan = await asyncio.to_thread(_get_scan,_hash(token))
    except Exception:
        raise HTTPException(503,"Download is temporarily unavailable.") from None
    if not scan or scan["status"] != "succeeded" or filename not in scan["files"]:
        raise HTTPException(404,"File not found.")
    content_type, content = scan["files"][filename]
    from fastapi.responses import Response as FileResponse
    return FileResponse(content=content,media_type=content_type,headers={"Content-Disposition":f'attachment; filename="{filename}"',"Cache-Control":"private, no-store"})


async def serve_public_scans():
    while True:
        try:
            job = await asyncio.to_thread(_claim_scan)
            if not job:
                await asyncio.sleep(3)
                continue
            token_hash, url, intent, request_text, selected_tools, inputs = job
            context = PublicToolContext(url=url, request_text=request_text,
                competitor_urls=(inputs or {}).get("competitor_urls", []), keyword_csv=(inputs or {}).get("keyword_csv", ""),
                skip_competitors=bool((inputs or {}).get("skip_competitors", False)))
            async def progress(tool_id: str, status: str, reason: str):
                await asyncio.to_thread(_progress, token_hash, tool_id, status, reason)
            runs = await asyncio.wait_for(run_tools(selected_tools, context, progress), timeout=SCAN_TIMEOUT_SECONDS)
            bundle = await context.site_bundle() if any(item != "keywords" for item in selected_tools) else None
            summary = bundle["summary"] if bundle else {"origin": url, "pages_scanned": 0, "robots_txt_available": False,
                "sitemap_found": False, "response_time_ms": None, "response_time_p75_ms": None,
                "core_web_vitals": "not measured by this tool selection", "findings": [], "pages": []}
            audit = next((item for item in runs if item.id == "audit" and item.status == "succeeded"), None)
            if audit:
                summary["ranked_findings"] = audit.data.get("ranked_findings", [])
            summary["request_focus"] = intent
            result = {**summary, "tool_runs": [item.as_dict() for item in runs], "selected_tools": selected_tools}
            files = bundle["files"] if bundle and "seo_files" in selected_tools else {}
            if "seo_files" in selected_tools:
                files.update(context.generated_files)
            all_failed = bool(runs) and all(item.status == "failed" for item in runs)
            _finish_scan(token_hash,"failed" if all_failed else "succeeded",result,files,
                         [item.as_dict() for item in runs])
        except asyncio.CancelledError:
            raise
        except Exception as error:
            # Error details can include target data; keep logs to exception class only.
            if "token_hash" in locals():
                try:
                    _progress(token_hash,"worker","failed","Scan stopped safely. Retry the request.")
                    _finish_scan(token_hash,"failed")
                except Exception:
                    pass
            import logging
            logging.warning("public scan worker error kind=%s sqlstate=%s reason=%s", type(error).__name__, getattr(error, "sqlstate", None), str(error) if isinstance(error, DatabaseConfigurationError) else "unavailable")
            await asyncio.sleep(2)
