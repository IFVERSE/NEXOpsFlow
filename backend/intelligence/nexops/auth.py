"""Who is calling, and for which organisation.

supabase : SUPABASE_URL set. Access tokens are verified with the project's public keys (ES256/RS256).
           Legacy HS256 tokens are confirmed with Supabase itself (needs SUPABASE_ANON_KEY); the shared
           secret is never held here. Organisation and role come from OUR members table, so removing a
           member takes effect immediately and user-editable token metadata is ignored.
keys     : NEXOPS_KEYS="secret:name:role[:org]" for service-to-service use.
local    : neither set; localhost only.
"""
from __future__ import annotations
import asyncio, hmac, os
import httpx
import jwt
from fastapi import HTTPException, Request

class SupabaseVerifier:
    def __init__(self, url: str, anon_key: str | None = None, key_client=None):
        self.url, self.anon = url.rstrip("/"), anon_key
        self.issuer = f"{self.url}/auth/v1"
        self.keys = key_client or jwt.PyJWKClient(f"{self.issuer}/.well-known/jwks.json", lifespan=600)

    async def verify(self, token: str) -> str:
        """Return the user id, or raise 401."""
        try:
            alg = jwt.get_unverified_header(token).get("alg")
            if alg in ("ES256", "RS256"):
                key = await asyncio.to_thread(self.keys.get_signing_key_from_jwt, token)
                claims = jwt.decode(token, key.key, algorithms=[alg], issuer=self.issuer,
                                    audience=os.getenv("SUPABASE_JWT_AUD", "authenticated"),
                                    options={"require": ["exp", "sub", "iss", "aud"]})
                if claims.get("is_anonymous"):
                    raise HTTPException(401, "anonymous sessions are not allowed")
                return claims["sub"]
            if alg == "HS256" and self.anon:
                async with httpx.AsyncClient(timeout=10) as c:
                    r = await c.get(f"{self.issuer}/user",
                                    headers={"apikey": self.anon, "Authorization": f"Bearer {token}"})
                if r.status_code == 200 and not r.json().get("is_anonymous"):
                    return r.json()["id"]
        except (jwt.PyJWTError, httpx.HTTPError, KeyError, ValueError):
            pass
        raise HTTPException(401, "invalid or expired sign-in")

def mode() -> str:
    return "supabase" if os.getenv("SUPABASE_URL") else "keys" if os.getenv("NEXOPS_KEYS") else "local"

async def authenticate(request: Request, store, verifier: SupabaseVerifier | None) -> dict:
    if verifier:
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        if scheme.lower() != "bearer" or not token:
            raise HTTPException(401, "sign in required")
        uid = await verifier.verify(token)
        orgs = store.memberships(uid)
        org = request.headers.get("x-org-id") or (next(iter(orgs)) if len(orgs) == 1 else None)
        if not orgs:
            raise HTTPException(403, f"user {uid} does not belong to an organisation yet")
        if org not in orgs:
            raise HTTPException(403, "choose an organisation you belong to (X-Org-Id)")
        return {"name": uid, "role": orgs[org], "org": org, "orgs": sorted(orgs)}
    keys = [k.split(":") for k in os.getenv("NEXOPS_KEYS", "").split(",") if k.count(":") in (2, 3)]
    if not keys:
        if os.getenv("NEXOPS_KEYS") or request.url.hostname not in ("localhost", "127.0.0.1", "testserver"):
            raise HTTPException(401, "configure SUPABASE_URL or NEXOPS_KEYS before exposing this service")
        return {"name": "local", "role": "admin", "org": "local", "orgs": ["local"]}
    given = request.headers.get("x-api-key", "").encode()
    for secret, name, role, *org in keys:
        if hmac.compare_digest(secret.encode(), given):
            o = org[0] if org else "local"
            return {"name": name, "role": role, "org": o, "orgs": [o]}
    raise HTTPException(401, "invalid API key")
