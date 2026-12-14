"""Facade used by the API, CLI and tests: classify -> plan -> orchestrate -> converse."""
from __future__ import annotations
import re
import datetime as dt, os
from urllib.parse import urlsplit
from . import calibration
from .agents import AGENTS, TOOLS
from .llm import LLM
from .orchestrator import Orchestrator
from .store import Store, current_org, new_id

def T(key, agent=None, deps=(), kind="agent", title="", **kw):
    return {"key": key, "agent": agent, "deps": list(deps), "kind": kind, "title": title or key.title(), **kw}

WORKFLOWS = {
    "seo_audit": [T("intake", "intake"), T("crawl", "crawl", ["intake"], weight=4, timeout=600),
                  T("diagnose", "technical", ["crawl"]), T("keywords", "keywords", ["intake"]),
                  T("plan", "planning", ["diagnose", "keywords", "crawl"]),
                  T("approval", deps=["plan"], kind="approval", risk="high", title="Review proposed changes"),
                  T("implement", deps=["approval"], kind="human", title="Apply and deploy changes"),
                  T("verify", "verify", ["implement"], timeout=600),
                  T("report", "report", ["verify", "diagnose", "crawl", "approval", "implement"])],
    "monitor": [T("intake", "intake"), T("crawl", "crawl", ["intake"], timeout=600),
                T("diagnose", "technical", ["crawl"]), T("report", "report", ["diagnose", "crawl"])],
    "content_brief": [T("intake", "intake"), T("brief", "brief", ["intake"]),
                      T("approval", deps=["brief"], kind="approval", risk="medium", title="Editorial approval"),
                      T("publish", deps=["approval"], kind="human", title="Write and publish"),
                      T("report", "report", ["approval", "publish"])],
    "seo_optimize": [T("intake", "intake"),
                     T("optimize", "seo-optimizer", ["intake"], title="Create original SEO metadata and content recommendations"),
                     T("approval", deps=["optimize"], kind="approval", risk="medium", title="Review SEO proposal"),
                     T("implement", deps=["approval"], kind="human", title="Apply approved changes manually"),
                     T("report", "report", ["optimize", "approval", "implement"])],
    "content_gap": [T("intake", "intake"),
                    T("research", "content-gap-research", ["intake"], title="Research competitor patterns and content gaps", timeout=900),
                    T("opportunity", "opportunity-scoring", ["research"], title="Score and qualify the content opportunity"),
                    T("draft", "original-content-synthesis", ["opportunity"], title="Create an original brand draft", timeout=300),
                    T("approval", deps=["draft"], kind="approval", risk="medium", title="Review original content"),
                    T("publish", deps=["approval"], kind="human", title="Publish through your CMS after approval"),
                    T("report", "report", ["publish", "approval", "draft", "opportunity", "research"])],
    "competitor_watch": [T("intake", "intake"),
                         T("watch", "competitor-watch", ["intake"], title="Scan competitor pages and compare with prior observations", timeout=900),
                         T("report", "report", ["watch"])],
    "general": [T("intake", "intake"), T("execute", deps=["intake"], kind="human", title="Carry out the work"),
                T("report", "report", ["execute"])],
}

def classify(text: str) -> tuple[str, float]:
    """Weighted keyword vote with a confidence; low confidence means ask, not guess."""
    signals = {"seo_audit": {"seo": 3, "audit": 2, "ranking": 2, "search visibility": 3, "improve": 1, "website": 1, "indexing": 2},
               "monitor": {"monitor": 4, "health check": 4, "check": 1, "scan": 2},
               "content_brief": {"article": 3, "blog": 3, "content brief": 5, "brief": 2, "write": 2}}
    scores = {k: sum(w for s, w in v.items() if re.search(rf"\b{s}\b", text.lower())) for k, v in signals.items()}
    best = max(scores, key=scores.get)
    total = sum(scores.values())
    return (best, round(scores[best] / (total + 1), 2)) if scores[best] >= 2 else ("general", 0.0)

class Engine:
    def __init__(self, db: str | None = None, tools: dict | None = None, backoff: float = 1.0):
        self.store, self.llm = Store(db or os.getenv("DATABASE_URL") or os.getenv("NEXOPS_DB", "nexops.db")), LLM()
        self.tools = {**TOOLS, **(tools or {})}
        self.agents = {k: cls(self) for k, cls in AGENTS.items()}
        self.orch = Orchestrator(self.store, self.agents, backoff=backoff)

    def create(self, text: str, owner: str, type: str | None = None, inputs: dict | None = None,
               idempotency_key: str | None = None) -> dict:
        if not text.strip():
            raise ValueError("describe the outcome you want")
        key = f"idem:{current_org()}:{owner}:{idempotency_key}" if idempotency_key else None
        with self.store.transaction(key):
            if idempotency_key:
                for r in self.store.list("request"):
                    if r.get("idem") == [owner, idempotency_key]:
                        return r
            kind, conf = (type, 1.0) if type else classify(text)
            if kind not in WORKFLOWS:
                raise ValueError(f"unknown workflow type: {kind}")
            req = {"id": new_id("req"), "text": text.strip(), "owner": owner, "type": kind, "confidence": conf,
                   "status": "planned", "inputs": inputs or {}, "idem": [owner, idempotency_key] if idempotency_key else None}
            req["request_id"] = req["id"]
            self.store.put("request", req)
            self.orch.create_tasks(req["id"], WORKFLOWS[kind])
            self.store.log(req["id"], owner, "request.created", type=kind, confidence=conf)
            return req

    def update_inputs(self, rid: str, **changes) -> None:
        """Atomic change to a request's inputs; None removes a key."""
        with self.store.transaction(rid):
            req = self.store.get("request", rid)
            for k, v in changes.items():
                req["inputs"].pop(k, None) if v is None else req["inputs"].__setitem__(k, v)
            self.store.put("request", req)

    def view(self, rid: str) -> dict:
        req = self.store.get("request", rid)
        if not req:
            raise KeyError(rid)
        inputs = {k: (f"<{len(v)} characters>" if k == "gsc_csv" else v) for k, v in req["inputs"].items()}
        return {"request": {**req, "inputs": inputs}, "tasks": [{**t, "output": None} for t in self.orch.tasks(rid)],
                "questions": [q | {"answer": None} for q in self.store.list("question", rid) if q["answer"] is None],
                "approvals": self.store.list("approval", rid), "deliverables": self.store.list("deliverable", rid)}

    # calibration from your own data
    def record_fix(self, rid: str, code: str, urls: list[str]) -> None:
        self.store.put("fix", {"id": f"{rid}:{code}", "request_id": rid, "code": code, "urls": urls,
                               "date": dt.date.today().isoformat()})

    def impact(self) -> dict:
        return calibration.impact_multipliers(self.store.list("snapshot"), self.store.list("fix"))

    def fitted_curve(self, site: str) -> dict | None:
        host = urlsplit(site if "://" in site else "https://" + site).netloc.lower()
        snaps = sorted((s for s in self.store.list("snapshot") if s["site"] == host), key=lambda s: s["period_end"])
        return calibration.fit_curve(snaps[-1]["rows"], self.settings()["brand_terms"]) if snaps else None

    def settings(self) -> dict:
        return self.store.get("settings", "org") or {"id": "org", "weights": {}, "brand_terms": []}

    def save_settings(self, weights: dict, brand_terms: list[str], actor: str) -> None:
        if set(weights) - {"critical", "high", "medium", "low"} or any(not 0 < v <= 100 for v in weights.values()):
            raise ValueError("weights: critical/high/medium/low, between 0 and 100")
        self.store.put("settings", {"id": "org", "weights": weights, "brand_terms": brand_terms})
        self.store.log(None, actor, "settings.changed", weights=weights, brand_terms=brand_terms)

    def weights(self) -> dict:
        return self.settings()["weights"]

    # learning from verified outcomes
    def record_outcome(self, rid: str, code: str, fixed: bool) -> None:
        self.store.put("outcome", {"id": f"{rid}:{code}", "request_id": rid, "code": code, "fixed": fixed})

    def success_rates(self) -> dict:
        tally: dict[str, list[int]] = {}
        for o in self.store.list("outcome"):
            tally.setdefault(o["code"], []).append(int(o["fixed"]))
        return {c: sum(v) / len(v) for c, v in tally.items() if len(v) >= 3}

    async def chat(self, message: str, user: str, request_id: str | None = None) -> dict:
        """Grounded assistant. It can explain and create requests; it cannot approve or execute."""
        m = message.lower().strip()
        if re.match(r"(please )?(audit|improve|monitor|scan|write|create|draft)\b", m):
            req = self.create(message, user)
            return {"reply": f"Created {req['type'].replace('_', ' ')} request. Starting now.", "request_id": req["id"]}
        requests = self.store.list("request")
        if request_id:
            requests = [r for r in requests if r["id"] == request_id]
        waiting = []
        for r in requests:
            for q in self.store.list("question", r["id"]):
                if q["answer"] is None and r["status"] == "needs_input":
                    waiting.append(f"Answer: {q['question']}")
            for t in self.orch.tasks(r["id"]):
                if t["status"] == "waiting_approval":
                    waiting.append(f"Approve or reject: {t['title']} ({r['text'][:50]})")
                elif t["status"] == "waiting_human":
                    waiting.append(f"Do: {t['title']}, then submit evidence")
                elif t["status"] == "failed":
                    waiting.append(f"Blocked at {t['title']}: {t['error']}")
        facts = {"requests": [{"text": r["text"], "status": r["status"]} for r in requests[-10:]], "needs_you": waiting}
        reply = await self.llm.complete("You are the NEXOpsFlow assistant. Answer briefly from the given facts.",
                                        {"question": message, "facts": facts})
        if not reply:
            found = [d for r in requests for d in self.store.list("deliverable", r["id"]) if d["kind"] == "findings"]
            if found and re.search(r"find|issue|problem|fix|seo", m):
                top = found[-1]["content"]["findings"][:3]
                reply = "Top issues:\n" + "\n".join(f"• {f['code']} ({f['severity']}, {len(f['urls'])} URL): {f['recommendation']}" for f in top)
            elif waiting:
                reply = "Waiting on you:\n" + "\n".join(f"• {w}" for w in waiting[:8])
            else:
                reply = ("Nothing needs you right now. " if requests else "No requests yet. ") + \
                        "Try: 'audit https://yoursite.com' or 'write a content brief'."
        return {"reply": reply, "request_id": request_id}
