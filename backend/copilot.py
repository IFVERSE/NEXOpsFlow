"""Public, read-only Copilot brain. It cannot select or execute platform tools."""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import threading
import time
from collections import deque
from urllib.parse import urlsplit

from intelligence.nexops.llm import LLM


SYSTEM_PROMPT = """You are the public NEXOpsFlow Copilot. Explain the product and help visitors shape an operational request.
NEXOpsFlow helps teams plan work, validate inputs, route approval gates, execute authorized workflows, and inspect evidence and outcomes.
You have no tools, workspace access, database access, shell, browser, or ability to submit or execute work. Never claim that you created, ran, approved, deployed, or verified anything.
For a request that needs workspace data or a protected action, explain that the visitor must sign in and have the appropriate workspace role. Protected actions require a persisted human approval. You cannot submit a request, access an account, or invoke an action.
Do not provide commands that access secrets or encourage bypassing access controls. Be concise, practical, and clear about uncertainty."""

_SENSITIVE_INPUT = re.compile(
    r"(?i)(?:gsk_[a-z0-9_-]{12,}|sk-[a-z0-9_-]{12,}|bearer\s+[a-z0-9._~+/-]{16,}|"
    r"(?:api[_-]?key|password|secret|token)\s*[:=]\s*\S{8,}|"
    r"postgres(?:ql)?://[^\s:/]+:[^\s@]+@)"
)


def deterministic_public_answer(message: str) -> dict:
    """Fast, local product guidance used when hosted inference is unavailable."""
    text = message.strip()
    query = re.sub(r"\s+", " ", text.lower())
    if re.search(r"\b(hi|hello|hey|good morning|good afternoon|good evening)\b", query) and len(query.split()) <= 7:
        reply = "Hello! I’m your NEXOpsFlow Copilot. I can explain workflows, approvals, workspaces, deliverables and troubleshooting. What are you trying to get done?"
    elif re.search(r"\b(what is|what does|about nexopsflow|explain nexopsflow)\b", query):
        reply = "NEXOpsFlow is an execution-oriented workflow platform. It helps a team turn a request into structured steps, validate inputs, route approvals, coordinate authorised work and keep an auditable record of decisions, evidence and outcomes. It is more than a task list: it connects the request to its controlled execution lifecycle."
    elif re.search(r"\b(approvals?|approve|human review|sign.?off)\b", query):
        reply = "Approvals are explicit control gates. A workflow can prepare a proposed action and its evidence, but a person with the required workspace permission must review and approve it before the protected step proceeds. The Copilot cannot approve work on anyone’s behalf."
    elif re.search(r"\b(workspace|tenant|role|permission|access)\b", query):
        reply = "Workspaces keep each organisation’s requests, deliverables, activity and membership separate. Sign in, open the correct workspace and use an account with the required role. I cannot inspect another workspace or reveal private records from this public chat."
    elif re.search(r"\b(workflow|process|how does it work|execution|request lifecycle)\b", query):
        reply = "A typical NEXOpsFlow lifecycle is: 1) describe the outcome and provide inputs; 2) validate the request; 3) prepare the workflow and dependencies; 4) collect any required human approvals; 5) execute authorised steps; 6) review evidence and deliverables; 7) record the outcome. Failed or blocked steps should be reviewed before retrying."
    elif re.search(r"\b(seo|audit|crawl|search console|website)\b", query) and not re.search(r"\b(create|submit|start|run|launch|deploy|monitor|scan|draft|write)\b", query):
        reply = "For a website or SEO task, start with the exact site URL, the goal, the relevant page or property, and any approved evidence such as a Search Console export. A crawl or audit can produce findings and recommendations; publishing, code changes and deployments remain separately authorised actions with review and verification."
    elif re.search(r"\b(create|submit|start|run|launch|deploy|monitor|scan|draft|write)\b", query):
        reply = "I can help shape that request, but this public chat cannot create, submit or run workspace work. Sign in and choose the intended workspace. A good request states: the outcome, target system or URL, scope, constraints, expected deliverable and how success should be verified. A human approval is still required for protected actions."
        return {"reply": reply, "provider": "deterministic", "requires_auth": True}
    elif re.search(r"\b(error|failed|failure|blocked|not working|troubleshoot|debug)\b", query):
        reply = "Let’s narrow it down. Check the affected workflow’s current status and latest activity first. Then capture the exact error text, the step that failed, when it happened and whether the issue is repeatable. Do not paste passwords, API keys or tokens. Share the safe error details and I can help identify the next diagnostic step."
    elif re.search(r"\b(ai|copilot|llm|model|free)\b", query):
        reply = "The Copilot uses a free-tier Groq model when that provider is correctly configured and available. If hosted inference is unavailable or rate-limited, this built-in logic mode still answers common NEXOpsFlow questions and helps structure requests. Logic mode does not pretend to be a generative model or perform workspace actions."
    else:
        reply = "I can help with NEXOpsFlow workflows, request planning, approvals, workspace access, deliverables and troubleshooting. Tell me the outcome you want and the part you are stuck on. For a more precise answer, include the relevant step and safe error text, but never include credentials."
    return {"reply": reply, "provider": "deterministic", "requires_auth": False}


def deterministic_workspace_answer(message: str, requests: list[dict], waiting: list[str], findings: list[dict]) -> str:
    """Answer common workspace questions from already-authorised, in-memory facts."""
    query = message.lower().strip()
    if re.search(r"\b(hello|hi|hey|good morning|good afternoon)\b", query) and len(query.split()) <= 7:
        return "Hello! I’m your NEXOpsFlow Copilot. I can help interpret your current requests, identify the next action and shape a safe workflow. What would you like to work on?"
    if re.search(r"\b(status|progress|pending|waiting|what needs me|what needs my attention|attention|next step)\b", query):
        if waiting:
            return "Here is what currently needs attention in this workspace:\n" + "\n".join(f"• {item}" for item in waiting[:8])
        if requests:
            return "I found " + str(len(requests)) + " recent request(s), and none currently report a human action waiting on you. Check each request’s latest recorded status and deliverables for its next step."
        return "There are no requests in the current workspace yet. Describe the outcome, target, scope and expected deliverable to start one."
    if findings and re.search(r"\b(find|issue|problem|fix|seo|finding|recommend)\b", query):
        top = findings[-1].get("content", {}).get("findings", [])[:5]
        if top:
            return "Here are the latest recorded findings in this workspace:\n" + "\n".join(
                f"• {item.get('code', 'Finding')} ({item.get('severity', 'unrated')}): {item.get('recommendation', 'Review the recorded evidence.')}" for item in top
            )
    if re.search(r"\b(approvals?|approve|sign.?off)\b", query):
        approvals = [item for item in waiting if "approve" in item.lower()]
        return ("Approval is a human control gate; I cannot approve on your behalf.\n" + "\n".join(f"• {item}" for item in approvals[:8])) if approvals else "No approval action is currently recorded as waiting for you in the selected request context. Open the request details to inspect its approval history."
    if re.search(r"\b(create|audit|monitor|scan|draft|write|improve)\b", query):
        return "I can help prepare this as a tracked workflow. Include the desired outcome, target URL or system, scope, constraints and expected deliverable. The request will follow its configured validation and approval gates; this chat response does not mean work has already been executed."
    return ("I can help with the current workspace using its recorded request state. "
            + (f"There are {len(requests)} recent request(s). " if requests else "There are no requests yet. ")
            + "Ask about status, pending approvals, findings or the next action, or describe the outcome you want to request.")


class PublicCopilot:
    """Small orchestration boundary for anonymous product help and request drafts."""

    def __init__(self, llm: LLM | None = None):
        self.llm = llm or LLM()

    @property
    def available(self) -> bool:
        return self.llm.provider == "groq" and self.llm.enabled

    async def answer(self, message: str) -> dict:
        text = message.strip()
        if _SENSITIVE_INPUT.search(text):
            return {"reply": "Please remove passwords, API keys, tokens, and database credentials before sending a message.",
                    "provider": "restricted"}
        if self.available:
            try:
                reply = await asyncio.wait_for(
                    self.llm.complete(SYSTEM_PROMPT, {"visitor_message": text}), timeout=9
                )
            except (TimeoutError, Exception):
                reply = None
            if isinstance(reply, str) and reply.strip():
                safe_reply = _SENSITIVE_INPUT.sub("[redacted]", reply.strip())
                return {"reply": safe_reply[:4000], "provider": "groq"}
        # Never turn a temporary model outage into a dead-end chat experience.
        return deterministic_public_answer(text)



def validate_json(text: str) -> dict:
    """Parse and pretty-print bounded JSON without evaluating its contents."""
    if len(text) > 12_000:
        raise ValueError("JSON input exceeds the public check limit")
    def reject_constant(_value):
        raise ValueError("non-standard JSON constant")

    value = json.loads(text, parse_constant=reject_constant)
    return {"valid": True, "formatted": json.dumps(value, ensure_ascii=False, indent=2),
            "kind": type(value).__name__}


def validate_url_syntax(text: str) -> dict:
    """Check URL syntax only; this does not fetch the target or prove ownership."""
    try:
        clean = text.strip()
        candidate = urlsplit(clean)
        valid = (len(clean) <= 2048 and not any(ord(char) <= 32 for char in clean)
                 and candidate.scheme in ("http", "https") and bool(candidate.netloc) and bool(candidate.hostname)
                 and not candidate.username and not candidate.password
                 and (candidate.port is None or 0 <= candidate.port <= 65535))
    except ValueError:
        candidate = None
        valid = False
    return {"valid": valid, "host": candidate.hostname if valid and candidate else None,
            "note": "Syntax check only; the target was not contacted and ownership was not verified."}


class PublicRateLimiter:
    """Conservative per-process fallback; shared storage is not provisioned in render.yaml."""

    def __init__(self, limit: int = 6, window_seconds: int = 60):
        self.limit = limit
        self.window_seconds = window_seconds
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, client_id: str) -> bool:
        key = hashlib.sha256(client_id.encode("utf-8", "replace")).hexdigest()
        now = time.monotonic()
        with self._lock:
            events = self._events.setdefault(key, deque())
            while events and now - events[0] >= self.window_seconds:
                events.popleft()
            if len(events) >= self.limit:
                return False
            events.append(now)
            if len(self._events) > 4096:
                for expired_key in [k for k, values in self._events.items() if not values or now - values[-1] >= self.window_seconds]:
                    self._events.pop(expired_key, None)
                while len(self._events) > 4096:
                    self._events.pop(next(iter(self._events)))
            return True
