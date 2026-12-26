"""HTTP API + Studio. Run: uvicorn nexops.api:app   (sign-in options: see auth.py)"""
from __future__ import annotations
import asyncio, os
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from . import admin as panel
from . import access as workspace_access
from .brand_profile import extract_brand
from . import calibration, knowledge, worker
from .auth import SupabaseVerifier, authenticate, mode
from .engine import Engine
from .seo import keywords
from .store import ORG

class NewRequest(BaseModel):
    text: str = Field(min_length=3, max_length=2000)
    type: str | None = None
    inputs: dict[str, str] = {}
    idempotency_key: str | None = None
class Answer(BaseModel):
    value: str = Field(min_length=1, max_length=2_000_000)
class Decision(BaseModel):
    approve: bool
    note: str = ""
    reviewed_hash: str
class Evidence(BaseModel):
    evidence: str = Field(min_length=3, max_length=2000)
class Chat(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    request_id: str | None = None

class SearchData(BaseModel):
    site: str = Field(min_length=3, max_length=200)
    period_end: str
    csv: str = Field(min_length=10, max_length=5_000_000)
class Settings(BaseModel):
    weights: dict[str, float] = {}
    brand_terms: list[str] = []

def create_app(engine: Engine | None = None) -> FastAPI:
    state = {"engine": engine}
    verifier = (SupabaseVerifier(os.environ["SUPABASE_URL"], os.getenv("SUPABASE_ANON_KEY"))
                if os.getenv("SUPABASE_URL") else None)

    def E() -> Engine:
        if state["engine"] is None:
            state["engine"] = Engine()
        return state["engine"]

    def kick(rid: str):
        E().store.enqueue(rid)          # durable: any worker, in any process, may pick it up

    @asynccontextmanager
    async def lifespan(app):
        email, password = os.getenv("SUPERADMIN_EMAIL"), os.getenv("SUPERADMIN_PASSWORD")
        if email and password:                       # seeds once; never overwrites an existing super admin
            panel.Admins(E().store).seed(email, password)
        task = None
        if os.getenv("NEXOPS_EMBEDDED_WORKER", "1") == "1":
            task = asyncio.create_task(worker.serve(E(), concurrency=2))
        yield
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    app = FastAPI(title="NEXOpsFlow Engine", version="4.1", lifespan=lifespan)

    async def user(request: Request) -> dict:       # async so the organisation context reaches the endpoint
        u = await authenticate(request, E().store, verifier)
        ORG.set(u["org"])
        return u

    def admin(u: dict = Depends(user)) -> dict:
        if u["role"] != "admin":
            raise HTTPException(403, "admins only")
        return u

    def owned(rid: str, u: dict) -> dict:
        r = E().store.get("request", rid)
        if not r or (u["role"] == "requester" and r["owner"] != u["name"]):
            raise HTTPException(404, "not found")
        return r

    for exc, code in ((ValueError, 400), (PermissionError, 403), (KeyError, 404)):
        def handler(request, e, code=code):
            return JSONResponse({"detail": str(e)}, status_code=code)
        app.add_exception_handler(exc, handler)

    @app.get("/")
    def studio():
        return FileResponse(Path(__file__).parent / "static" / "studio.html")

    @app.get("/api/requests")
    def list_requests(u=Depends(user)):
        return [{k: r[k] for k in ("id", "text", "type", "status", "owner")} for r in E().store.list("request")
                if u["role"] != "requester" or r["owner"] == u["name"]][::-1]

    @app.post("/api/requests", status_code=201)
    async def new_request(body: NewRequest, u=Depends(user)):
        r = E().create(body.text, u["name"], body.type, body.inputs, body.idempotency_key)
        kick(r["id"])
        return {"id": r["id"], "type": r["type"], "confidence": r["confidence"]}

    @app.get("/api/requests/{rid}")
    def view(rid: str, u=Depends(user)):
        owned(rid, u)
        return E().view(rid)

    @app.get("/api/requests/{rid}/events")
    def events(rid: str, after: int = 0, u=Depends(user)):
        owned(rid, u)
        return E().store.events(rid, after)

    @app.post("/api/requests/{rid}/questions/{qid}")
    async def answer(rid: str, qid: str, body: Answer, u=Depends(user)):
        owned(rid, u)
        q = E().store.get("question", qid)
        if not q or q["request_id"] != rid:
            raise HTTPException(404, "not found")
        E().orch.answer(qid, body.value, u["name"])
        kick(rid)
        return {"ok": True}

    @app.post("/api/approvals/{aid}")
    async def decide(aid: str, body: Decision, u=Depends(user)):
        a = E().store.get("approval", aid)
        if not a:
            raise HTTPException(404, "not found")
        E().orch.decide(aid, body.approve, u["name"], u["role"], body.note, body.reviewed_hash)
        kick(a["request_id"])
        return {"ok": True}

    @app.post("/api/requests/{rid}/tasks/{key}/complete")
    async def complete(rid: str, key: str, body: Evidence, u=Depends(user)):
        owned(rid, u)
        E().orch.complete_human(rid, key, u["name"], body.evidence)
        kick(rid)
        return {"ok": True}

    @app.post("/api/requests/{rid}/tasks/{key}/retry")
    async def retry(rid: str, key: str, u=Depends(user)):
        owned(rid, u)
        E().orch.retry(rid, key, u["name"])
        kick(rid)
        return {"ok": True}

    @app.post("/api/requests/{rid}/cancel")
    def cancel(rid: str, u=Depends(user)):
        owned(rid, u)
        E().orch.cancel(rid, u["name"])
        return {"ok": True}

    @app.post("/api/chat")
    async def chat(body: Chat, u=Depends(user)):
        if body.request_id:
            owned(body.request_id, u)
        elif u["role"] == "requester":
            raise HTTPException(400, "select a request first")
        out = await E().chat(body.message, u["name"], body.request_id)
        if out["request_id"] and out["request_id"] != body.request_id:
            kick(out["request_id"])
        return out

    @app.get("/api/knowledge")
    def get_knowledge(u=Depends(user)):
        return knowledge.status(E().store)

    @app.post("/api/knowledge/check")
    async def check(u=Depends(user)):
        try:
            return await knowledge.check_for_updates(E().store)
        except Exception as e:
            raise HTTPException(502, f"could not check: {type(e).__name__}")

    app.include_router(panel.router(E, kick))
    app.include_router(workspace_access.router(E))

    @app.get("/api/products/examtice/brand-profile")
    async def examtice_brand_profile(u=Depends(user)):
        profile = await extract_brand("https://www.examtice.com/")
        saved = {**profile, "id": "examtice", "product": "Examtice", "organization": "Iris Tech & Media Ltd"}
        E().store.put("product_profile", saved)
        return saved

    @app.get("/admin")
    def admin_page():
        return FileResponse(Path(__file__).parent / "static" / "admin.html", headers={
            "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; "
                                       "style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"})

    @app.get("/api/config")
    def config():                    # public: what the sign-in screen needs (anon key is publishable)
        return {"auth": mode(), "supabase_url": os.getenv("SUPABASE_URL"), "anon_key": os.getenv("SUPABASE_ANON_KEY")}

    @app.get("/api/me")
    def me(u=Depends(user)):
        return u

    @app.post("/api/search-data")
    def search_data(body: SearchData, u=Depends(user)):
        if u["role"] == "requester":
            raise HTTPException(403, "approvers and admins only")
        snap = calibration.save_snapshot(E().store, body.site, body.period_end, keywords.parse_csv(body.csv))
        E().store.log(None, u["name"], "search_data.saved", site=snap["site"], period_end=snap["period_end"])
        return {"site": snap["site"], "rows": len(snap["rows"])}

    @app.get("/api/calibration")
    def get_calibration(site: str = "", u=Depends(user)):
        return {"curve": E().fitted_curve(site) if site else None, "impact": E().impact(),
                "settings": E().settings()}

    @app.put("/api/settings")
    def put_settings(body: Settings, u=Depends(admin)):
        E().save_settings(body.weights, body.brand_terms, u["name"])
        return {"ok": True}

    @app.get("/api/health")
    def health(u=Depends(user)):
        return {"ok": True, "audit_intact": E().store.verify_audit(), "model": E().llm.enabled}

    return app

app = create_app()
