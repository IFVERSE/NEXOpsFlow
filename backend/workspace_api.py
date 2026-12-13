"""Authenticated workspace API. No standalone accounts or administrative endpoints."""
import asyncio
import os
from contextlib import asynccontextmanager
from typing import Literal
from uuid import UUID

import httpx
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from hosted_worker import main
from intelligence.nexops.engine import Engine
from intelligence.nexops.orchestrator import digest
from intelligence.nexops.store import as_org


class Command(BaseModel):
    workspace: UUID
    action: Literal["list", "create", "view", "answer", "decide", "complete", "retry", "cancel", "ask"]
    kind: Literal["general", "content_brief", "monitor", "seo_audit"] = "general"
    request: str = Field(default="", max_length=80)
    target: str = Field(default="", max_length=80)
    value: str = Field(default="", max_length=64000)
    approval: bool = False
    digest: str = Field(default="", max_length=64)
    consent: bool = False
    submission: UUID | None = None


@asynccontextmanager
async def lifespan(app):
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
        if len(rows) != 1 or rows[0]["organization_id"] != os.environ["EXAMTICE_ORG_ID"]:
            raise HTTPException(403)
        return uid, rows[0]["role_key"]


def dispatch(e, cmd, uid, role):
    store = e.store
    review = role in ("admin", "reviewer")
    value = cmd.value.strip()
    if cmd.action == "list":
        requests = [r for r in store.list("request") if r["owner"] == uid or review]
        return {"runs": [{k: r[k] for k in ("id", "type", "text", "status")}
                         for r in reversed(requests[-100:])]}
    if cmd.action == "create":
        if not cmd.submission or not 3 <= len(value) <= 2000:
            raise HTTPException(422)
        inputs = {}
        if cmd.kind in ("monitor", "seo_audit"):
            if role != "admin" or not cmd.consent:
                raise HTTPException(403)
            inputs = {"url": "https://www.examtice.com/", "authorised": "yes", "max_pages": "20"}
        elif cmd.kind == "content_brief":
            if not cmd.consent:
                raise HTTPException(422)
            inputs = {"topic": value}
        with store.transaction("submission:" + str(cmd.submission)):
            request = e.create(value, uid, cmd.kind, inputs, str(cmd.submission))
            if request["type"] != cmd.kind or request["text"] != value:
                raise HTTPException(409)
            if request["status"] == "planned":
                store.enqueue(request["id"])
        return {"id": request["id"]}
    rid = cmd.request
    req = store.get("request", rid)
    if not req or not (review or req["owner"] == uid):
        raise HTTPException(404)
    owner = req["owner"] == uid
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
        return {"id": rid, "status": req["status"], "owner": owner,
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
    if engine is None:
        engine = Engine(os.environ["DATABASE_URL"])
    with as_org(str(cmd.workspace)):
        try:
            if cmd.action in ("view", "list", "ask", "create"):
                result = dispatch(engine, cmd, uid, role)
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
