"""Admin panel back end.

Who gets in: ONLY the seeded super admin, and people the super admin grants. This is separate from
Studio sign-in: a Studio API key or Supabase user (even with role 'admin') cannot open the panel.
  super  : everything, including granting and revoking admins
  admin  : operations, members, settings, audit. Cannot grant access to anyone.
"""
from __future__ import annotations
import hashlib, hmac, os, re, secrets, time
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from .store import as_org

PLATFORM = "_platform"                 # reserved organisation that holds admin accounts
COOKIE = "nx_admin"
SESSION_SECONDS, MAX_FAILS, LOCK_SECONDS, MIN_PASSWORD = 8 * 3600, 5, 900, 12
SCRYPT = dict(n=2**15, r=8, p=3, maxmem=64 * 1024 * 1024, dklen=32)

def _hash(password: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    return salt.hex() + "$" + hashlib.scrypt(password.encode(), salt=salt, **SCRYPT).hex()

def _matches(password: str, stored: str) -> bool:
    return hmac.compare_digest(_hash(password, bytes.fromhex(stored.split("$")[0])), stored)

_DUMMY = _hash("no-such-account")      # same work for unknown emails, so they cannot be probed

def _email(value: str) -> str:
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
        raise ValueError("enter a valid email address")
    return value

def _check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"password needs at least {MIN_PASSWORD} characters")

class Admins:
    def __init__(self, store):
        self.store = store

    def all(self) -> list[dict]:
        with as_org(PLATFORM):
            return self.store.list("admin")

    def get(self, email: str) -> dict | None:
        with as_org(PLATFORM):
            return self.store.get("admin", email)

    def save(self, admin: dict) -> None:
        with as_org(PLATFORM):
            self.store.put("admin", admin)

    def log(self, actor: str, action: str, **data) -> None:
        with as_org(PLATFORM):
            self.store.log(None, actor, action, **data)

    def create(self, email: str, password: str, role: str) -> None:
        self.save({"id": _email(email), "role": role, "password": _hash(password), "must_change": True,
                   "created": time.time()})

    def end_sessions(self, email: str) -> None:
        with as_org(PLATFORM), self.store.transaction():
            for s in self.store.list("session"):
                if s["email"] == email or s["expires"] < time.time():
                    self.store.delete("session", s["id"])

    def seed(self, email: str, password: str, replace: bool = False) -> bool:
        """Create the single super admin. With replace=True (command line only) reset or move it."""
        _check_password(password)
        email = _email(email)
        with self.store.transaction("seed-superadmin"):
            supers = [a for a in self.all() if a["role"] == "super"]
            if supers and not replace:
                return False
            for old in supers:
                with as_org(PLATFORM):
                    self.store.delete("admin", old["id"])
                self.end_sessions(old["id"])
            self.create(email, password, "super")
            self.end_sessions(email)
            self.log("system", "admin.super_seeded", email=email)
        return True

    # ---- sign-in -------------------------------------------------------
    def login(self, email: str, password: str, ip: str) -> tuple[str, dict]:
        email = email.strip().lower()
        key = hashlib.sha256(f"{email}|{ip}".encode()).hexdigest()
        with as_org(PLATFORM), self.store.transaction(f"login:{key}"):
            a = self.store.get("attempt", key) or {"id": key, "fails": 0, "until": 0}
        if a["until"] > time.time():
            raise HTTPException(429, "too many attempts; try again in 15 minutes")
        admin = self.get(email)
        ok = _matches(password, admin["password"] if admin else _DUMMY) and admin is not None
        with as_org(PLATFORM), self.store.transaction(f"login:{key}"):
            if not ok:
                a = self.store.get("attempt", key) or a
                a["fails"] += 1
                if a["fails"] >= MAX_FAILS:
                    a.update(fails=0, until=time.time() + LOCK_SECONDS)
                self.store.put("attempt", a)
            else:
                self.store.delete("attempt", key)
        if not ok:
            self.log(email[:100] or "?", "admin.login_failed", ip=ip)
            raise HTTPException(401, "wrong email or password")
        token = secrets.token_urlsafe(32)
        with as_org(PLATFORM):
            self.store.put("session", {"id": hashlib.sha256(token.encode()).hexdigest(), "email": email,
                                       "expires": time.time() + SESSION_SECONDS})
        self.log(email, "admin.login", ip=ip)
        return token, admin

    def session(self, token: str) -> dict | None:
        with as_org(PLATFORM):
            s = self.store.get("session", hashlib.sha256(token.encode()).hexdigest())
        if not s or s["expires"] < time.time():
            return None
        return self.get(s["email"])          # re-read every time, so revocation is immediate

class Login(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)
class Password(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)
class Grant(BaseModel):
    email: str = Field(max_length=200)
class Member(BaseModel):
    org: str = Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_-]{1,60}$")
    user_id: str = Field(min_length=1, max_length=100)
    role: str
class OrgSettings(BaseModel):
    weights: dict[str, float] = {}
    brand_terms: list[str] = []

def temporary_password() -> str:
    return secrets.token_urlsafe(12)

def router(E, kick) -> APIRouter:
    r = APIRouter(prefix="/api/admin")
    A = lambda: Admins(E().store)

    def csrf(request: Request):
        # a custom header cannot be sent cross-site without a CORS preflight, which we never allow
        if request.method != "GET" and request.headers.get("x-admin") != "1":
            raise HTTPException(403, "missing X-Admin header")

    def signed_in(request: Request, _=Depends(csrf)) -> dict:
        admin = A().session(request.cookies.get(COOKIE, ""))
        if not admin:
            raise HTTPException(401, "sign in required")
        return admin

    def admin(a: dict = Depends(signed_in)) -> dict:
        if a["must_change"]:
            raise HTTPException(403, "change your temporary password first")
        return a

    def superadmin(a: dict = Depends(admin)) -> dict:
        if a["role"] != "super":
            raise HTTPException(403, "only the super admin can manage admin access")
        return a

    def org_or_404(org: str) -> str:
        if org not in E().store.orgs():
            raise HTTPException(404, "no such organisation")
        return org

    @r.post("/login", dependencies=[Depends(csrf)])
    def login(body: Login, request: Request, response: Response):
        token, a = A().login(body.email, body.password, request.client.host if request.client else "?")
        secure = os.getenv("NEXOPS_COOKIE_SECURE") == "1" or request.url.hostname not in ("localhost", "127.0.0.1", "testserver")
        response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, secure=secure, samesite="strict")
        return {"email": a["id"], "role": a["role"], "must_change": a["must_change"]}

    @r.post("/logout")
    def logout(response: Response, a=Depends(signed_in)):
        A().end_sessions(a["id"])
        response.delete_cookie(COOKIE)
        return {"ok": True}

    @r.get("/me")
    def me(a=Depends(signed_in)):
        return {"email": a["id"], "role": a["role"], "must_change": a["must_change"]}

    @r.post("/password")
    def password(body: Password, response: Response, a=Depends(signed_in)):
        if not _matches(body.current, a["password"]):
            raise HTTPException(403, "current password is wrong")
        _check_password(body.new)
        if body.new == body.current:
            raise ValueError("choose a different password")
        A().save({**a, "password": _hash(body.new), "must_change": False})
        A().end_sessions(a["id"])                       # sign in again everywhere
        response.delete_cookie(COOKIE)
        A().log(a["id"], "admin.password_changed")
        return {"ok": True}

    # ---- admin access (super only) -----------------------------------------
    @r.get("/admins")
    def admins(a=Depends(superadmin)):
        return [{"email": x["id"], "role": x["role"], "pending": x["must_change"]} for x in A().all()]

    @r.post("/admins", status_code=201)
    def grant(body: Grant, a=Depends(superadmin)):
        email, pw = _email(body.email), temporary_password()
        with E().store.transaction(f"admin:{email}"):
            if A().get(email):
                raise ValueError("that person already has access")
            A().create(email, pw, "admin")
        A().log(a["id"], "admin.granted", email=email)
        return {"email": email, "temporary_password": pw}

    def target(email: str) -> dict:
        t = A().get(email.lower())
        if not t:
            raise HTTPException(404, "no such admin")
        if t["role"] == "super":
            raise ValueError("the super admin is managed only from the command line")
        return t

    @r.post("/admins/{email}/reset")
    def reset(email: str, a=Depends(superadmin)):
        t, pw = target(email), temporary_password()
        A().save({**t, "password": _hash(pw), "must_change": True})
        A().end_sessions(t["id"])
        A().log(a["id"], "admin.password_reset", email=t["id"])
        return {"email": t["id"], "temporary_password": pw}

    @r.delete("/admins/{email}")
    def revoke(email: str, a=Depends(superadmin)):
        t = target(email)
        with as_org(PLATFORM):
            E().store.delete("admin", t["id"])
        A().end_sessions(t["id"])
        A().log(a["id"], "admin.revoked", email=t["id"])
        return {"ok": True}

    # ---- operations -------------------------------------------------------
    @r.get("/overview")
    def overview(a=Depends(admin)):
        e, orgs = E(), []
        for org in e.store.orgs():
            with as_org(org):
                requests, tasks = e.store.list("request"), e.store.list("task")
                status: dict[str, int] = {}
                for q in requests:
                    status[q["status"]] = status.get(q["status"], 0) + 1
                orgs.append({"org": org, "requests": len(requests), "status": status,
                             "failed_tasks": sum(t["status"] == "failed" for t in tasks),
                             "pending_approvals": sum(x["status"] == "pending" for x in e.store.list("approval")),
                             "audit_intact": e.store.verify_audit()})
        with as_org(PLATFORM):
            platform_ok = e.store.verify_audit()
        return {"orgs": orgs, "queue": e.store.queue_depth(), "database": "postgres" if e.store.pg else "sqlite",
                "model": e.llm.enabled, "admin_audit_intact": platform_ok}

    @r.get("/requests")
    def requests(a=Depends(admin)):
        out = []
        for org in E().store.orgs():
            with as_org(org):
                failed: dict[str, list] = {}
                for t in E().store.list("task"):
                    if t["status"] == "failed":
                        failed.setdefault(t["request_id"], []).append(
                            {"key": t["key"], "error": t["error"], "retryable": t["kind"] == "agent"})
                out += [{"org": org, "id": q["id"], "text": q["text"], "status": q["status"], "owner": q["owner"],
                         "failed": failed.get(q["id"], [])} for q in E().store.list("request")]
        return out[::-1][:200]

    @r.post("/orgs/{org}/requests/{rid}/cancel")
    def cancel(org: str, rid: str, a=Depends(admin)):
        with as_org(org_or_404(org)):
            if not E().store.get("request", rid):
                raise HTTPException(404, "not found")
            E().orch.cancel(rid, a["id"])
        return {"ok": True}

    @r.post("/orgs/{org}/requests/{rid}/tasks/{key}/retry")
    def retry(org: str, rid: str, key: str, a=Depends(admin)):
        with as_org(org_or_404(org)):
            E().orch.retry(rid, key, a["id"])
            kick(rid)
        return {"ok": True}

    # ---- members, settings, audit ------------------------------------------
    @r.get("/members")
    def members(a=Depends(admin)):
        return E().store.all_members()

    @r.post("/members")
    def set_member(body: Member, a=Depends(admin)):
        E().store.add_member(body.org, body.user_id.strip(), body.role)
        with as_org(body.org):
            E().store.log(None, a["id"], "member.set", user=body.user_id, role=body.role)
        return {"ok": True}

    @r.delete("/orgs/{org}/members/{user_id}")
    def remove_member(org: str, user_id: str, a=Depends(admin)):
        with as_org(org_or_404(org)):
            E().store.remove_member(org, user_id)
            E().store.log(None, a["id"], "member.removed", user=user_id)
        return {"ok": True}

    @r.get("/orgs/{org}/settings")
    def get_settings(org: str, a=Depends(admin)):
        with as_org(org_or_404(org)):
            return E().settings()

    @r.put("/orgs/{org}/settings")
    def put_settings(org: str, body: OrgSettings, a=Depends(admin)):
        with as_org(org_or_404(org)):
            E().save_settings(body.weights, body.brand_terms, a["id"])
        return {"ok": True}

    @r.get("/audit")
    def audit(org: str = PLATFORM, a=Depends(admin)):
        if org != PLATFORM:
            org_or_404(org)
        with as_org(org):
            return {"intact": E().store.verify_audit(), "events": E().store.events()[-200:][::-1]}

    return r
