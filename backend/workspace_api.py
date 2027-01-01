"""Authenticated workspace API. No standalone accounts or administrative endpoints."""
import asyncio
import json
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from typing import Literal
from uuid import UUID

import httpx
import dns.exception
import website_ownership as ownership
from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from hosted_worker import (configured_workers, database_url, initialize_workers, main,
                           set_supervisor, supervisor_status, update_configured_workers,
                           worker_status)
from public_scans import client_ip, router as public_scans_router, serve_public_scans
from intelligence.nexops.engine import Engine
from intelligence.nexops.content_gap import competitor_urls as validate_competitor_urls, first_party_search_signals
from intelligence.nexops.orchestrator import digest
from intelligence.nexops.seo.optimizer import validate_candidate
from intelligence.nexops.store import as_org
from intelligence.search_service import app as search_analysis_app
from copilot import PublicCopilot, PublicRateLimiter, validate_json, validate_url_syntax


class Command(BaseModel):
    workspace: UUID
    action: Literal["list", "create", "view", "answer", "decide", "complete", "retry", "cancel", "ask", "export", "tool_catalog", "tool_history", "ai_visibility_observe", "ai_visibility_list", "crux_query", "tool_workflow_run", "tool_workflow_approve"]
    kind: Literal["general", "content_brief", "content_gap", "competitor_watch", "monitor", "seo_audit", "seo_optimize"] = "general"
    request: str = Field(default="", max_length=80)
    target: str = Field(default="", max_length=80)
    value: str = Field(default="", max_length=64000)
    approval: bool = False
    digest: str = Field(default="", max_length=64)
    consent: bool = False
    submission: UUID | None = None
    asset: UUID | None = None
    max_pages: int = Field(default=20, ge=1, le=20)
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
    prompt: str = Field(default="", max_length=1200)
    brand_names: list[str] = Field(default_factory=list, max_length=10)
    form_factor: Literal["PHONE", "DESKTOP", "TABLET"] | None = None
    region: str = Field(default="", max_length=80)
    language: str = Field(default="", max_length=40)
    idempotency_key: UUID | None = None
    workflow_run_id: str = Field(default="", max_length=80)
    approved_step: str = Field(default="", max_length=80)
    approval_id: str = Field(default="", max_length=80)


class PublicCopilotMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    message: str = Field(min_length=1, max_length=1200)
    quick_check: Literal["json", "url"] | None = None
    check_input: str = Field(default="", max_length=12000)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value):
        clean = value.strip()
        if not clean:
            raise ValueError("message cannot be blank")
        return clean


public_copilot_limiter = PublicRateLimiter()


@asynccontextmanager
async def lifespan(app):
    # Always start the supervisor. It owns connection validation/retries and
    # reports each configured worker as starting, idle, or degraded. Previously
    # this preflight returned early on an invalid DB URL, silently suppressing
    # every worker and leaving /health with an empty map.
    initialize_workers()
    set_supervisor("running")
    loops = asyncio.create_task(main(), name="nexops-worker-supervisors")

    def observe_supervisor(task):
        if task.cancelled():
            set_supervisor("stopped")
            update_configured_workers("stopped")
            return
        error = task.exception()
        if error is None:
            safe_error = {"kind": "UnexpectedSupervisorExit", "category": "unexpected_exit"}
        else:
            safe_error = {"kind": type(error).__name__, "category": "supervisor_exception"}
        set_supervisor("failed", error=safe_error)
        update_configured_workers("failed", error=safe_error)
        if error is None:
            logging.error("Worker supervisor exited unexpectedly")
        else:
            logging.error("Worker supervisor failed (kind=%s)", type(error).__name__)

    loops.add_done_callback(observe_supervisor)
    public_scans = asyncio.create_task(serve_public_scans(), name="nexops-public-scans")
    try:
        yield
    finally:
        for task in (loops, public_scans):
            task.cancel()
        await asyncio.gather(loops, public_scans, return_exceptions=True)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.router.routes.extend(search_analysis_app.routes)
app.include_router(public_scans_router)
engine = None


@app.get("/health")
def health():
    return {"status": "online", "workers": worker_status(),
            "supervisor": supervisor_status(), "readiness": readiness_snapshot()}


def readiness_snapshot():
    workers = worker_status()
    configured = configured_workers()
    now = time.time()

    def database_connected(name):
        return workers.get(name, {}).get("database_connected_at") is not None

    def heartbeat_fresh(name):
        heartbeat = workers.get(name, {}).get("last_heartbeat_at")
        if not isinstance(heartbeat, (int, float)):
            return False
        age = now - heartbeat
        return 0 <= age <= 120

    database_ready = bool(configured) and all(database_connected(name) for name in configured)
    worker_states_ready = bool(configured) and all(
        workers.get(name, {}).get("state") in ("idle", "processing") for name in configured
    )
    heartbeats_ready = bool(configured) and all(heartbeat_fresh(name) for name in configured)
    supervisor_ready = supervisor_status().get("state") == "running"
    errors = {
        name: workers.get(name, {}).get("last_error")
        for name in configured if workers.get(name, {}).get("last_error")
    }
    for name in configured:
        if not heartbeat_fresh(name) and name not in errors:
            errors[name] = {"category": "heartbeat_stale_or_missing"}

    return {
        "ready": bool(configured) and supervisor_ready and database_ready
                 and worker_states_ready and heartbeats_ready,
        "database": "connected" if database_ready else "unverified",
        "heartbeats": "fresh" if heartbeats_ready else "stale_or_missing",
        "workers": {name: workers.get(name, {}).get("state", "starting") for name in configured},
        "errors": errors,
    }


@app.get("/ready")
def ready(response: Response):
    result = readiness_snapshot()
    if not result["ready"]:
        response.status_code = 503
    return result


@app.get("/")
def root_health():
    """Lightweight public liveness endpoint for Render and external uptime checks."""
    return {"status": "online", "service": "nexopsflow", "workers": worker_status(),
            "supervisor": supervisor_status(), "readiness": readiness_snapshot()}


@app.post("/copilot/public/chat")
async def public_copilot_chat(body: PublicCopilotMessage, request: Request):
    """Anonymous product Q&A and bounded validation; no tools or tenant data."""
    client_id = client_ip(request)
    if not public_copilot_limiter.allow(client_id):
        raise HTTPException(429, "Copilot request limit reached. Try again shortly.")
    if body.quick_check:
        try:
            if body.quick_check == "json":
                result = validate_json(body.check_input)
            else:
                result = validate_url_syntax(body.check_input)
        except (ValueError, TypeError, RecursionError):
            result = {"valid": False, "error": "Input is not valid for this check."}
        return {"reply": "Quick check complete. This check did not execute code or contact a website.",
                "provider": "deterministic", "requires_auth": False, "quick_check": result}
    try:
        result = await asyncio.wait_for(PublicCopilot().answer(body.message), timeout=32)
    except TimeoutError:
        result = {"reply": "The Copilot timed out. Please retry in a moment.",
                  "provider": "unavailable", "requires_auth": False}
    return result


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
    if cmd.action == "tool_catalog":
        from intelligence.nexops.integrations.catalog import category_catalog, provider_catalog
        return {"tools": e.tool_registry.catalog(), "workflows": e.tool_workflow_registry.catalog(),
                "categories": category_catalog(), "providers": provider_catalog(),
                "metrics": {key: int(value) for key, value in e.tool_executor.metrics.items()}}
    if cmd.action == "tool_history":
        if role != "admin":
            raise HTTPException(403)
        return {"runs": e.tool_executor.history()}
    if cmd.action == "ai_visibility_list":
        if role != "admin":
            raise HTTPException(403)
        runs = sorted(store.list("ai_visibility_observation"), key=lambda item: item.get("observed_at", ""), reverse=True)
        return {"observations": runs[:50]}
    if cmd.action in ("ai_visibility_observe", "crux_query", "tool_workflow_run", "tool_workflow_approve"):
        raise HTTPException(409, "Provider actions must use the asynchronous execution endpoint.")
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
            start_url = f"https://{verified_host}/"
            if cmd.target_url.strip():
                from urllib.parse import urlsplit
                try:
                    candidate = urlsplit(cmd.target_url.strip())
                    if (candidate.scheme != "https" or (candidate.hostname or "").lower() != verified_host.lower()
                            or candidate.username or candidate.password or candidate.port not in (None, 443)
                            or candidate.fragment):
                        raise ValueError
                except ValueError:
                    raise HTTPException(422, "Audit URL must be HTTPS on the exact verified hostname.") from None
                start_url = cmd.target_url.strip()
            inputs = {"url": start_url, "authorised": "yes", "max_pages": str(cmd.max_pages),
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
            if target_host != verified_host:
                raise HTTPException(403, "The target page must use the exact verified website hostname.")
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


async def dispatch_provider_tool(e, cmd, uid, role):
    if role != "admin" or (cmd.action != "tool_workflow_approve" and (not cmd.consent or not cmd.idempotency_key)):
        raise HTTPException(403, "Workspace administrator, explicit provider consent, and an idempotency key are required.")
    from intelligence.nexops.toolkit import ToolContext
    from intelligence.nexops.integrations.crux import CruxInput
    context = ToolContext(actor_id=uid, organization_id=str(cmd.workspace), role=role, consent=cmd.consent)
    store = e.store
    try:
        if cmd.action in ("tool_workflow_run", "tool_workflow_approve"):
            if cmd.action == "tool_workflow_run":
                if not cmd.prompt.strip() or not cmd.target_url.strip() or not cmd.idempotency_key:
                    raise HTTPException(422, "A prompt, public URL, and idempotency key are required.")
                run_id = "wf_" + cmd.idempotency_key.hex
                inputs = {"prompt": cmd.prompt, "brand_names": cmd.brand_names, "region": cmd.region,
                          "language": cmd.language, "url": cmd.target_url, "form_factor": cmd.form_factor}
                result = await e.tool_workflow_executor.run("search_observation@1.0.0", inputs, context,
                    run_id=run_id, idempotency_key=str(cmd.idempotency_key))
                if result["status"] == "waiting_approval":
                    completed = {item["step"]: item for item in e.tool_workflow_executor.history(run_id)}
                    observation = completed.get("grok_observation")
                    if observation and observation.get("output"):
                        record_ai_observation(store, observation["output"], observation.get("execution_id"))
                return result
            if not cmd.workflow_run_id or not cmd.approved_step or not cmd.approval_id:
                raise HTTPException(422, "Workflow run, step, and approval token are required.")
            gate = store.get("tool_workflow_step", f"{cmd.workflow_run_id}:{cmd.approved_step}")
            if not gate or gate.get("status") != "waiting_approval" or gate.get("approval_id") != cmd.approval_id:
                raise HTTPException(409, "Approval gate is no longer current.")
            workflow = store.get("tool_workflow", cmd.workflow_run_id)
            if not workflow or workflow.get("actor_id") != uid:
                raise HTTPException(404)
            return await e.tool_workflow_executor.run(workflow["workflow"], workflow["inputs"], context,
                run_id=cmd.workflow_run_id, approvals={cmd.approved_step: cmd.approval_id}, idempotency_key=cmd.workflow_run_id)
        if cmd.action == "ai_visibility_observe":
            if not cmd.prompt.strip():
                raise HTTPException(422, "Enter a research prompt.")
            output = await e.tool_executor.execute("grok_visibility_observe@1.0.0",
                {"prompt": cmd.prompt, "brand_names": cmd.brand_names, "region": cmd.region, "language": cmd.language},
                context, str(cmd.idempotency_key))
            if output.cached:
                return {"observation": record_ai_observation(store, output.output, output.execution_id), "cached": True}
            observation = record_ai_observation(store, output.output, output.execution_id)
            return {"observation": observation, "cached": False}
        if not cmd.target_url.strip():
            raise HTTPException(422, "Enter the public HTTPS URL to query.")
        payload = CruxInput(url=cmd.target_url, form_factor=cmd.form_factor).model_dump(exclude_none=True)
        output = await e.tool_executor.execute("chrome_crux_query@1.0.0", payload, context, str(cmd.idempotency_key))
        return {"result": output.output, "cached": output.cached}
    except HTTPException:
        raise
    except ValidationError:
        raise HTTPException(422, "Check the URL and provider query inputs.") from None
    except PermissionError as error:
        raise HTTPException(403, str(error)) from None
    except (httpx.HTTPError, RuntimeError, ValueError, TimeoutError):
        raise HTTPException(503, "Provider request failed or is not configured. Check status and retry with a new observation key.") from None


def record_ai_observation(store, observation, execution_id=None):
    """Assign repeat numbers atomically and keep execution history consistent with evidence."""
    with store.transaction(f"ai-observation:{observation['repeat_group']}"):
        previous = store.get("ai_visibility_observation", observation["id"])
        if previous:
            return previous
        matches = [item for item in store.list("ai_visibility_observation")
                   if item.get("repeat_group") == observation["repeat_group"]]
        recorded = {**observation, "observation_number": len(matches) + 1}
        store.put("ai_visibility_observation", recorded)
        if execution_id:
            execution = store.get("tool_execution", execution_id)
            if execution:
                execution["output"] = recorded
                store.put("tool_execution", execution)
        return recorded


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
        try:
            url = database_url()
        except RuntimeError:
            raise HTTPException(503, "Workflow engine is not configured")
        engine = Engine(url)
    with as_org(str(cmd.workspace)):
        try:
            if cmd.action in ("ai_visibility_observe", "crux_query", "tool_workflow_run", "tool_workflow_approve"):
                result = await dispatch_provider_tool(engine, cmd, uid, role)
            elif cmd.action in ("view", "list", "ask", "create", "tool_catalog", "tool_history", "ai_visibility_list"):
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

@app.get("/workspace/{workspace}/requests/{request_id}/deliverables/{deliverable_id}/download")
async def download_deliverable(
    workspace: UUID,
    request_id: str,
    deliverable_id: str,
    authorization: str = Header(default=""),
):
    """Download one persisted deliverable after re-checking tenant and request access."""
    global engine
    uid, role = await membership(authorization, workspace)
    if engine is None:
        try:
            engine = Engine(database_url())
        except RuntimeError:
            raise HTTPException(503, "Workflow engine is not configured") from None

    with as_org(str(workspace)):
        request = engine.store.get("request", request_id)
        if not request or not (request.get("owner") == uid or role in ("admin", "reviewer")):
            raise HTTPException(404, "Deliverable not found")
        deliverable = next(
            (item for item in engine.store.list("deliverable", request_id)
             if item.get("id") == deliverable_id),
            None,
        )
        if not deliverable:
            raise HTTPException(404, "Deliverable not found")

        document = {
            "id": deliverable.get("id"),
            "request_id": request_id,
            "kind": deliverable.get("kind"),
            "title": deliverable.get("title"),
            "version": deliverable.get("version"),
            "status": deliverable.get("status"),
            "created_by_agent": deliverable.get("agent"),
            "content": deliverable.get("content"),
        }
        payload = json.dumps(document, ensure_ascii=False, indent=2, default=str).encode("utf-8")
        if len(payload) > 10 * 1024 * 1024:
            raise HTTPException(413, "Deliverable is too large to download in one response")

        title = re.sub(r"[^A-Za-z0-9._-]+", "-", str(deliverable.get("title") or "deliverable"))
        title = title.strip(".-_")[:80] or "deliverable"
        version = deliverable.get("version", 1)
        filename = f"{title}-v{version}.json"
        return Response(
            content=payload,
            media_type="application/json; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
            },
        )

