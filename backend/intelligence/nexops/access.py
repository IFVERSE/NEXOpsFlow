"""Super-admin controlled email allowlist for the Iris Tech & Media workspace."""
from __future__ import annotations
import os, re, time
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from .admin import Admins, COOKIE
from .store import as_org
ORG = os.getenv("NEXOPS_DEFAULT_ORG", "iris-tech-media")

class AccessToggle(BaseModel):
    email: str = Field(min_length=5, max_length=200)
    enabled: bool
    note: str = Field(default="", max_length=500)

def router(engine_factory) -> APIRouter:
    r = APIRouter(prefix="/api/admin/access", tags=["workspace access"])
    def actor(request: Request):
        if request.method != "GET" and request.headers.get("x-admin") != "1":
            raise HTTPException(403, "missing X-Admin header")
        admin = Admins(engine_factory().store).session(request.cookies.get(COOKIE, ""))
        if not admin or admin.get("must_change") or admin.get("role") != "super":
            raise HTTPException(403, "super-admin access required")
        return admin
    @r.get("")
    def list_access(_=Depends(actor)):
        store = engine_factory().store
        with as_org("_platform"):
            return sorted(store.list("workspace_access"), key=lambda item: item["email"])
    @r.put("")
    def toggle(body: AccessToggle, a=Depends(actor)):
        email = body.email.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            raise HTTPException(422, "enter a valid email address")
        store = engine_factory().store
        with as_org("_platform"):
            old = store.get("workspace_access", email) or {"id": email, "email": email, "org": ORG, "created_at": time.time()}
            record = {**old, "enabled": body.enabled, "updated_at": time.time(), "updated_by": a["id"], "note": body.note}
            store.put("workspace_access", record)
        if not body.enabled and record.get("provisioned_user_id"):
            store.remove_member(record["org"], record["provisioned_user_id"])
        Admins(store).log(a["id"], "workspace.access_toggled", email=email, enabled=body.enabled)
        return {"email": email, "enabled": body.enabled, "org": record["org"]}
    return r
