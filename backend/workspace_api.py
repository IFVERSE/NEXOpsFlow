"""Authenticated workspace API. No standalone accounts or administrative endpoints."""
import asyncio
import json
import os
from contextlib import asynccontextmanager
from typing import Literal
from uuid import UUID

import httpx
import dns.exception
import website_ownership as ownership
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from hosted_worker import main
from intelligence.nexops.engine import Engine
from intelligence.nexops.content_gap import competitor_urls as validate_competitor_urls, first_party_search_signals
from intelligence.nexops.orchestrator import digest
from intelligence.nexops.seo.optimizer import validate_candidate
from intelligence.nexops.store import as_org


class Command(BaseModel):
    workspace: UUID
    action: Literal["list", "create", "view", "answer", "decide", "complete", "retry", "cancel", "ask", "export"]
    kind: Literal["general", "content_brief", "content_gap", "competitor_watch", "monitor", "seo_audit", "seo_optimize"] = "general"
    request: str = Field(default="", max_length=80)
    target: str = Field(default="", max_length=80)
    value: str = Field(default="", max_length=64000)
    approval: bool = False
    digest: str = Field(default="", max_length=64)
    consent: bool = False
    submission: UUID | None = None
    asset: UUID | None = None
    competitor_urls: str = Field(default="", max_length=2000)
    audience: str = Field(default="", max_length=800)
    brand_voice: str = Field(default="", max_length=2500)
    first_party_insights: str = Field(default="", max_length=5000)
    performance_observations: str = Field(default="", max_length=3000)
    gsc_csv: str = Field(default="", max_length=30000)
    target_url: str = Field(default="", max_length=2048)
    primary_query: str = Field(default="", max_length=256)
    current_title: str = Field(default="", max_length=300)
    current_description: str = Field(default="", max_length=500)
    current_headings: str = Field(default="", max_length=2500)
    query_impressions: str = Field(default="", max_length=24)
    query_position: str = Field(default="", max_length=24)
    query_ctr: str = Field(default="", max_length=24)
    page_impressions: str = Field(default="", max_length=24)
    page_position: str = Field(default="", max_length=24)
    page_ctr: str = Field(default="", max_length=24)
    opportunity_components: str = Field(default="", max_length=2000)


@asynccontextmanager
async def lifespan(app):
    if not os.getenv("DATABASE_URL"):
        # Domain verification needs only Supabase Auth and its data API.
        yield
        return
    loops = asyncio.create_task(main())
    try:
        yield
    finally:
        loops.cancel()
        await asyncio.gather(loops, return_exceptions=True)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
engine = None


@app.get("/health")
def health():
    return {"status": "online"}


async def membership(token, workspace):
    if not token.startswith("Bearer "):
        raise HTTPException(401)
    headers = {"apikey": os.environ["SUPABASE_PUBLISHABLE_KEY"], "Authorization": token}
    async with httpx.AsyncClient(base_url=os.environ["SUPABASE_URL"], headers=headers, timeout=8) as client:
        identity = await client.get("/auth/v1/user")
        if identity.status_code != 200 or identity.json().get("is_anonymous"):
            raise HTTPException(401)
        uid = identity.json()["id"]
        result = await client.get("/rest/v1/workspace_members", params={
            "user_id": "eq." + uid, "workspace_id": "eq." + str(workspace),
            "select": "organization_id,role_key"})
        if result.status_code != 200:
            raise HTTPException(503)
        rows = result.json()
        if len(rows) != 1:
            raise HTTPException(403)
        return uid, rows[0]["role_key"]


@app.post("/websites/verify")
async def verify_website(cmd: ownership.VerifyWebsite, authorization: str = Header(default="")):
    try:
        uid, role = await membership(authorization, cmd.workspace)
        if role != "admin":
            raise HTTPException(403)
        return await asyncio.wait_for(ownership.verify(cmd, uid), timeout=20)
    except (TimeoutError, httpx.HTTPError, dns.exception.DNSException):
        raise HTTPException(503, "Verification unavailable") from None


def dispatch(e, cmd, uid, role, verified_host=None):
    store = e.store
    review = role in ("admin", "reviewer")
    value = cmd.value.strip()
    if cmd.action == "list":
        requests = [r for r in store.list("request") if r["owner"] == uid or review]
        queue = store.queue_states()
        return {"runs": [{k: r[k] for k in ("id", "type", "text", "status")} | {"queue": queue.get(r["id"])}
                         for r in reversed(requests[-100:])]}
    if cmd.action == "create":
        if not cmd.submission or not 3 <= len(value) <= 2000:
            raise HTTPException(422)
        inputs = {}
        if cmd.kind in ("monitor", "seo_audit"):
            if role != "admin" or not cmd.consent or not verified_host:
                raise HTTPException(403)
            inputs = {"url": f"https://{verified_host}/", "authorised": "yes", "max_pages": "20",
                      "asset": str(cmd.asset), "gsc_csv": "skip"}
        elif cmd.kind == "content_brief":
            if not cmd.consent:
                raise HTTPException(422)
            inputs = {"topic": value}
        elif cmd.kind == "seo_optimize":
            if role != "admin" or not cmd.consent or not verified_host:
                raise HTTPException(403)
            from urllib.parse import urlsplit
            try:
                target_host = (urlsplit(cmd.target_url).hostname or "").lower()
            except ValueError:
                raise HTTPException(422, "Enter a valid HTTPS target URL.") from None
            if target_host != verified_host and not target_host.endswith("." + verified_host):
                raise HTTPException(403, "The target page must be on the verified website.")
            inputs = {"topic": value, "authorised": "yes", "target_url": cmd.target_url.strip(),
                      "primary_query": cmd.primary_query.strip(), "current_title": cmd.current_title.strip(),
                      "current_description": cmd.current_description.strip(), "current_headings": cmd.current_headings.strip(),
                      "first_party_insights": cmd.first_party_insights.strip(), "audience": cmd.audience.strip(),
                      "brand_voice": cmd.brand_voice.strip(), "query_impressions": cmd.query_impressions.strip(),
                      "query_position": cmd.query_position.strip(), "query_ctr": cmd.query_ctr.strip(),
                      "page_impressions": cmd.page_impressions.strip(), "page_position": cmd.page_position.strip(),
                      "page_ctr": cmd.page_ctr.strip()}
            try:
                if not cmd.opportunity_components.strip():
                    raise ValueError("All five operator-scored opportunity components are required.")
                components = json.loads(cmd.opportunity_components)
                if not isinstance(components, dict):
                    raise ValueError("Enter the five opportunity scores as valid JSON values.")
                inputs["opportunity_components"] = components
                inputs["gsc_candidate"] = validate_candidate(inputs)
                inputs["opportunity_components"] = inputs["gsc_candidate"]["opportunity_score"]["components"]
            except ValueError as error:
                raise HTTPException(422, str(error)) from None
        elif cmd.kind == "content_gap":
            if not cmd.consent:
                raise HTTPException(422, "Consent is required before sending source and brand context for AI analysis.")
            try:
                sources = validate_competitor_urls(cmd.competitor_urls)
                search_signals = first_party_search_signals(cmd.gsc_csv)
            except ValueError as error:
                raise HTTPException(422, str(error)) from None
            inputs = {"topic": value, "competitor_urls": "\n".join(sources), "authorised": "yes",
                      "audience": cmd.audience.strip(), "brand_voice": cmd.brand_voice.strip(),
                      "first_party_insights": cmd.first_party_insights.strip(),
                      "performance_observations": cmd.performance_observations.strip(),
                      "gsc_csv": cmd.gsc_csv, "search_signals": search_signals}
        elif cmd.kind == "competitor_watch":
            if not cmd.consent:
                raise HTTPException(422, "Consent is required before scanning competitor pages.")
            try:
                sources = validate_competitor_urls(cmd.competitor_urls)
            except ValueError as error:
                raise HTTPException(422, str(error)) from None
            inputs = {"competitor_urls": "\n".join(sources), "authorised": "yes",
                      "performance_observations": cmd.performance_observations.strip()}
        with store.transaction("submission:" + str(cmd.submission)):
            request = e.create(value, uid, cmd.kind, inputs, str(cmd.submission))
            if (request["type"] != cmd.kind or request["text"] != value or
                    request["inputs"].get("asset") != inputs.get("asset") or
                    (cmd.kind in ("content_gap", "competitor_watch", "seo_optimize") and request["inputs"] != inputs)):
                raise HTTPException(409)
            if request["status"] == "planned":
                store.enqueue(request["id"])
        return {"id": request["id"]}
    rid = cmd.request
    req = store.get("request", rid)
    if not req or not (review or req["owner"] == uid):
        raise HTTPException(404)
    owner = req["owner"] == uid
    if cmd.action == "export":
        if req["type"] != "seo_audit" or req["status"] == "cancelled":
            raise HTTPException(409)
        approval = store.get("approval", cmd.target)
        if not approval or approval["request_id"] != rid or approval["status"] != "approved":
            raise HTTPException(403)
        step = next(t for t in e.orch.tasks(rid) if t["key"] == approval["task_key"])
        subject = e.orch.subject(step)
        if step["status"] != "succeeded" or digest(subject) != approval["hash"] or cmd.digest != approval["hash"]:
            raise HTTPException(409)
        store.log(rid, uid, "delivery.export", hash=cmd.digest)
        return {"request": rid, "website": req["inputs"]["url"], "approval": approval["id"],
                "sha256": cmd.digest, "subject": subject,
                "instructions": ["Review drafts against the site's templates.", "Test the changes in a private preview.",
                                 "Deploy through your approved process.", "Record deployment evidence to start verification."]}
    if cmd.action == "view":
        view = e.view(rid)
        approvals = []
        for item in view["approvals"]:
            decision = dict(item)
            if item["status"] == "pending":
                task = next(t for t in view["tasks"] if t["key"] == item["task_key"])
                subject = e.orch.subject(task)
                if digest(subject) == item["hash"]:
                    decision["subject"] = subject
                    ready = {t["key"] for t in view["tasks"] if t["status"] == "succeeded"} | {task["key"]}
                    decision["next_steps"] = [t["title"] for t in view["tasks"]
                                              if task["key"] in t["deps"] and set(t["deps"]) <= ready]
            approvals.append(decision)
        return {"id": rid, "status": req["status"], "owner": owner, "website": req["inputs"].get("url"),
                "queue": store.queue_states().get(rid),
                "tasks": [{k: t[k] for k in ("key", "title", "status", "kind", "attempts")} for t in view["tasks"]],
                "questions": view["questions"], "approvals": approvals,
                "deliverables": view["deliverables"],
                "events": [{"type": ev["type"], "ts": ev["ts"]} for ev in store.events(rid)[-40:]]}
    if cmd.action == "ask":
        if not cmd.consent or not 1 <= len(value) <= 2000:
            raise HTTPException(422)
        return None
    if req["status"] in ("completed", "cancelled"):
        raise HTTPException(409)
    if cmd.action == "decide":
        if not review or len(cmd.digest) != 64:
            raise HTTPException(403)
        a = store.get("approval", cmd.target)
        if not a or a["request_id"] != rid or a["hash"] != cmd.digest:
            raise HTTPException(409)
        e.orch.decide(cmd.target, cmd.approval, uid, "approver", value[:2000], cmd.digest)
    elif not owner and role != "admin":
        raise HTTPException(403)
    elif cmd.action == "answer":
        q = store.get("question", cmd.target)
        if not q or q["request_id"] != rid or not value or q["key"] in ("url", "authorised"):
            raise HTTPException(409)
        e.orch.answer(cmd.target, value, uid)
    elif cmd.action == "complete":
        e.orch.complete_human(rid, cmd.target, uid, value[:2000])
    elif cmd.action == "retry":
        e.orch.retry(rid, cmd.target, uid)
    elif cmd.action == "cancel":
        e.orch.cancel(rid, uid)
        return {"id": rid}
    store.enqueue(rid)
    return {"id": rid}


@app.post("/workspace")
async def workspace(cmd: Command, authorization: str = Header(default="")):
    global engine
    uid, role = await membership(authorization, cmd.workspace)
    host = None
    if cmd.action == "create" and cmd.kind in ("monitor", "seo_audit", "seo_optimize"):
        if role != "admin" or not cmd.consent or not cmd.asset:
            raise HTTPException(403)
        host = await ownership.verified_host(cmd.workspace, asset=cmd.asset)
    if engine is None:
        if not os.getenv("DATABASE_URL"):
            raise HTTPException(503, "Workflow engine is not configured")
        engine = Engine(os.environ["DATABASE_URL"])
    with as_org(str(cmd.workspace)):
        try:
            if cmd.action in ("view", "list", "ask", "create"):
                result = dispatch(engine, cmd, uid, role, host)
            else:
                with engine.store.transaction(cmd.request):
                    result = dispatch(engine, cmd, uid, role)
            if cmd.action == "ask":
                # Keep chat read-only and scoped to the selected request.
                answer = await engine.chat("Question: " + cmd.value, uid, cmd.request)
                return {"reply": answer["reply"]}
            return result
        except (ValueError, KeyError, PermissionError):
            raise HTTPException(409, "Refresh the workflow and check the current action.") from None
