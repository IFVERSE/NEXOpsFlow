"""Supabase identity and isolated guest / organisation membership resolution."""
from __future__ import annotations
import asyncio, hmac, os, re
import httpx, jwt
from fastapi import HTTPException, Request
from .store import as_org
class SupabaseVerifier:
    def __init__(self, url: str, anon_key: str | None = None, key_client=None):
        self.url, self.anon = url.rstrip("/"), anon_key
        self.issuer = f"{self.url}/auth/v1"
        self.keys = key_client or jwt.PyJWKClient(f"{self.issuer}/.well-known/jwks.json", lifespan=600)
    async def verify_identity(self, token: str) -> dict:
        try:
            alg = jwt.get_unverified_header(token).get("alg")
            if alg in ("ES256", "RS256"):
                key = await asyncio.to_thread(self.keys.get_signing_key_from_jwt, token)
                claims = jwt.decode(token, key.key, algorithms=[alg], issuer=self.issuer, audience=os.getenv("SUPABASE_JWT_AUD", "authenticated"), options={"require": ["exp", "sub", "iss", "aud"]})
                if claims.get("is_anonymous"): raise HTTPException(401, "anonymous sessions are not allowed")
                return {"id": claims["sub"], "email": (claims.get("email") or "").strip().lower(), "email_verified": claims.get("email_verified") is True}
            if alg == "HS256" and self.anon:
                async with httpx.AsyncClient(timeout=10) as c:
                    r = await c.get(f"{self.issuer}/user", headers={"apikey": self.anon, "Authorization": f"Bearer {token}"})
                if r.status_code == 200:
                    user = r.json()
                    if not user.get("is_anonymous"): return {"id": user["id"], "email": (user.get("email") or "").strip().lower(), "email_verified": bool(user.get("email_confirmed_at"))}
        except (jwt.PyJWTError, httpx.HTTPError, KeyError, ValueError): pass
        raise HTTPException(401, "invalid or expired sign-in")
    async def verify(self, token: str) -> str:
        return (await self.verify_identity(token))["id"]
def mode() -> str:
    return "supabase" if os.getenv("SUPABASE_URL") else "keys" if os.getenv("NEXOPS_KEYS") else "local"
async def authenticate(request: Request, store, verifier: SupabaseVerifier | None) -> dict:
    if verifier:
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not token: raise HTTPException(401, "sign in required")
        identity = await verifier.verify_identity(token); uid, email = identity["id"], identity["email"]
        orgs = store.memberships(uid)
        # Every verified user gets an isolated personal sandbox before approval.
        # It uses the same queue/orchestrator but no shared organisation context.
        if not orgs and identity["email_verified"]:
            guest_org = "guest-" + re.sub(r"[^a-zA-Z0-9]", "", uid)[:48]
            store.add_member(guest_org, uid, "requester")
            orgs = store.memberships(uid)
        if email and identity["email_verified"]:
            with as_org("_platform"): grant = store.get("workspace_access", email)
            if grant and grant.get("enabled") and grant.get("provisioned_user_id") in (None, uid):
                store.add_member(grant.get("org", "iris-tech-media"), uid, "requester")
                with as_org("_platform"): store.put("workspace_access", {**grant, "provisioned_user_id": uid})
                orgs = store.memberships(uid)
        with as_org("_platform"): grant = store.get("workspace_access", email) if email else None
        if grant and not grant.get("enabled") and grant.get("provisioned_user_id") == uid:
            store.remove_member(grant.get("org", "iris-tech-media"), uid); orgs = store.memberships(uid)
        requested = request.headers.get("x-org-id")
        org = requested or (next(iter(orgs)) if len(orgs) == 1 else None)
        if not orgs: raise HTTPException(403, "sign in with a verified email address to start your private workspace")
        if org not in orgs: raise HTTPException(403, "choose a workspace you belong to (X-Org-Id)")
        return {"name": uid, "email": email, "role": orgs[org], "org": org, "orgs": sorted(orgs)}
    keys = [k.split(":") for k in os.getenv("NEXOPS_KEYS", "").split(",") if k.count(":") in (2, 3)]
    if not keys:
        if os.getenv("NEXOPS_KEYS") or request.url.hostname not in ("localhost", "127.0.0.1", "testserver"): raise HTTPException(401, "configure SUPABASE_URL or NEXOPS_KEYS before exposing this service")
        return {"name": "local", "role": "admin", "org": "local", "orgs": ["local"]}
    given = request.headers.get("x-api-key", "").encode()
    for secret, name, role, *org in keys:
        if hmac.compare_digest(secret.encode(), given):
            o = org[0] if org else "local"; return {"name": name, "role": role, "org": o, "orgs": [o]}
    raise HTTPException(401, "invalid API key")
