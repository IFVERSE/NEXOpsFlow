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
from .toolkit import Permission, ToolCategory, ToolContext, ToolDefinition, ToolExecutor, ToolRegistry
from .toolkit.workflow import ToolWorkflow, ToolWorkflowExecutor, WorkflowRegistry, WorkflowStep
from .integrations.crux import CruxInput, CruxOutput, query_crux
from .integrations.xai_visibility import VisibilityInput, VisibilityOutput, observe_visibility
import httpx
import inspect
from pydantic import BaseModel, Field, JsonValue, create_model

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
        self.legacy_tools = {**TOOLS, **(tools or {})}
        self.tool_registry = ToolRegistry()
        self._register_legacy_tools()
        self.tool_registry.register(ToolDefinition(
            name="chrome_crux_query", version="1.0.0", category=ToolCategory.ANALYTICS,
            description="Query Chrome UX Report field metrics for a public HTTPS URL.", input_model=CruxInput,
            output_model=CruxOutput, handler=query_crux, permission=Permission.EXTERNAL_BILLABLE,
            timeout_seconds=25, max_attempts=2, idempotent=True,
            retryable_exceptions=(httpx.TimeoutException, httpx.NetworkError)))
        self.tool_registry.register(ToolDefinition(
            name="grok_visibility_observe", version="1.0.0", category=ToolCategory.AI_SEARCH,
            description="Record one cited Grok API web-search observation for a prompt.", input_model=VisibilityInput,
            output_model=VisibilityOutput, handler=observe_visibility, permission=Permission.EXTERNAL_BILLABLE,
            timeout_seconds=65, max_attempts=1, idempotent=False))
        self.tool_executor = ToolExecutor(self.tool_registry, self.store)
        self.tool_workflow_registry = WorkflowRegistry(self.tool_registry)
        self.tool_workflow_registry.register(ToolWorkflow(
            name="search_observation", version="1.0.0",
            description="Collect Grok web-search and CrUX evidence concurrently, then pause for a human review record.",
            steps=(
                WorkflowStep("grok_observation", "grok_visibility_observe@1.0.0", payload={
                    "prompt": {"$ref": "input.prompt"}, "brand_names": {"$ref": "input.brand_names"},
                    "region": {"$ref": "input.region"}, "language": {"$ref": "input.language"}}),
                WorkflowStep("crux_observation", "chrome_crux_query@1.0.0", payload={
                    "url": {"$ref": "input.url"}, "form_factor": {"$ref": "input.form_factor"}}),
                WorkflowStep("review_evidence", None, depends_on=("grok_observation", "crux_observation"), approval_required=True),
            )))
        self.tool_workflow_executor = ToolWorkflowExecutor(self.tool_workflow_registry, self.tool_executor, self.store)
        self.agents = {k: cls(self) for k, cls in AGENTS.items()}
        self.orch = Orchestrator(self.store, self.agents, backoff=backoff)

    def _register_legacy_tools(self) -> None:
        """Expose existing agent capabilities through the versioned shared executor."""
        models = {
            "crawl": {"url": (str, Field(min_length=8, max_length=2048)), "max_pages": (int, Field(default=100, ge=1, le=500))},
            "diagnose": {"crawl": (dict, ...), "success_rates": (dict, {}), "impact": (dict, {}), "weights": (dict, {})},
            "pagespeed": {"url": (str, Field(min_length=8, max_length=2048))},
            "keywords": {"text": (str, Field(min_length=1, max_length=30000)), "fitted": (JsonValue | None, None)},
            "fixes": {"findings": (list[dict], ...), "crawl": (dict, ...)},
            "competitor_page": {"url": (str, Field(min_length=8, max_length=2048))},
        }
        positional = {"crawl": ("url",), "diagnose": ("crawl", "success_rates", "impact", "weights"),
                      "pagespeed": ("url",), "keywords": ("text", "fitted"),
                      "fixes": ("findings", "crawl"), "competitor_page": ("url",)}
        categories = {"crawl": ToolCategory.TECHNICAL_SEO, "diagnose": ToolCategory.TECHNICAL_SEO,
                      "pagespeed": ToolCategory.TECHNICAL_SEO, "keywords": ToolCategory.ANALYTICS,
                      "fixes": ToolCategory.ENGINEERING, "competitor_page": ToolCategory.CONTENT}
        descriptions = {"crawl": "Robots-aware, public-address-safe website crawler.",
                        "diagnose": "Technical SEO diagnostics from a crawl record.",
                        "pagespeed": "PageSpeed diagnostics for a website origin.",
                        "keywords": "Analyze a first-party Search Console CSV export.",
                        "fixes": "Propose reviewable code and content changes from findings.",
                        "competitor_page": "Fetch one authorized public page while honoring robots policy."}
        for name, function in self.legacy_tools.items():
            input_model = create_model(f"{name.title().replace('_', '')}Input", **models[name]) if name in models else create_model(
                f"{name.title().replace('_', '')}Input", arguments=(dict, ...))
            output_model = create_model(f"{name.title().replace('_', '')}Output", result=(JsonValue, ...))
            async def invoke(_function=function, _name=name, **payload):
                if _name == "competitor_page" and self.legacy_tools.get(_name) is not TOOLS.get(_name):
                    value = _function(**payload)
                    if inspect.isawaitable(value):
                        value = await value
                    return {"result": value}
                if _name not in models:
                    arguments = payload.get("arguments", {})
                    args, kwargs = arguments.get("args", []), dict(arguments.get("kwargs", {}))
                else:
                    order = positional.get(_name, ())
                    args = [payload[key] for key in order if key in payload]
                    kwargs = {key: value for key, value in payload.items() if key not in order}
                if _name == "crawl":
                    kwargs = {key: value for key, value in kwargs.items() if key != "url"}
                value = _function(*args, **kwargs)
                if inspect.isawaitable(value):
                    value = await value
                return {"result": value}
            permission = (Permission.EXTERNAL_CONSENT if name in ("crawl", "pagespeed", "competitor_page") else
                          Permission.DRAFT_PROPOSAL if name == "fixes" else
                          Permission.WORKSPACE_READ if name in models else Permission.WORKSPACE_ADMIN)
            self.tool_registry.register(ToolDefinition(
                name=f"seo_{name}", version="1.0.0", category=categories.get(name, ToolCategory.TECHNICAL_SEO),
                description=descriptions.get(name, "Existing registered NEXOpsFlow tool."),
                input_model=input_model, output_model=output_model, handler=invoke, permission=permission,
                timeout_seconds=600 if name in ("crawl", "competitor_page") else 65 if name == "pagespeed" else 45,
                max_attempts=1, idempotent=True))

    def agent_tool(self, name: str, agent_context: dict):
        request = agent_context["request"]
        inputs = request.get("inputs", {})
        role = "admin" if request.get("type") in ("seo_audit", "monitor", "seo_optimize") else "member"
        context = ToolContext(actor_id=request["owner"], organization_id=current_org(), role=role,
                              consent=inputs.get("authorised") == "yes")
        async def invoke(*args, **kwargs):
            if name == "competitor_page":
                kwargs.pop("fetcher", None)
            order = {"crawl": ("url",), "diagnose": ("crawl", "success_rates", "impact", "weights"),
                     "pagespeed": ("url",), "keywords": ("text", "fitted"),
                     "fixes": ("findings", "crawl"), "competitor_page": ("url",)}.get(name, ())
            payload = ({key: value for key, value in zip(order, args)} | kwargs) if order else {
                "arguments": {"args": args, "kwargs": kwargs}}
            if name == "crawl":
                payload.setdefault("max_pages", 100)
            result = await self.tool_executor.execute(f"seo_{name}@1.0.0",
                payload, context)
            return result.output["result"]
        return invoke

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
