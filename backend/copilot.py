"""Public, read-only Copilot brain. It cannot select or execute platform tools."""
from __future__ import annotations

import hashlib
import json
import threading
import time
from collections import deque
from urllib.parse import urlsplit

from intelligence.nexops.llm import LLM


SYSTEM_PROMPT = """You are the public NEXOpsFlow Copilot. Explain the product and help visitors shape an operational request.
NEXOpsFlow helps teams plan work, validate inputs, route approval gates, execute authorized workflows, and inspect evidence and outcomes.
You have no tools, workspace access, database access, shell, browser, or ability to submit or execute work. Never claim that you created, ran, approved, deployed, or verified anything.
For a request that needs workspace data or a protected action, explain that the visitor must sign in and have the appropriate workspace role. Protected actions require a persisted human approval.
Do not provide commands that access secrets or encourage bypassing access controls. Be concise, practical, and clear about uncertainty."""


class PublicCopilot:
    """Small orchestration boundary for anonymous product help and request drafts."""

    def __init__(self, llm: LLM | None = None):
        self.llm = llm or LLM()

    @property
    def available(self) -> bool:
        return self.llm.provider == "groq" and self.llm.enabled

    async def answer(self, message: str) -> dict:
        text = message.strip()
        if _asks_for_protected_action(text):
            return {
                "reply": "I can help you prepare this request, but submitting or running it requires signing in to a workspace. Protected actions also need the right role and a recorded approval.",
                "provider": "restricted",
                "requires_auth": True,
                "request_draft": text,
            }
        if not self.available:
            return {
                "reply": "The AI Copilot is temporarily unavailable. You can still use the public site checks, or sign in to prepare a workspace request.",
                "provider": "unavailable",
                "requires_auth": False,
            }
        reply = await self.llm.complete(SYSTEM_PROMPT, {"visitor_message": text})
        if not reply:
            return {
                "reply": "I could not reach the Copilot provider just now. Please retry in a moment, or sign in to continue with a workspace request.",
                "provider": "unavailable",
                "requires_auth": False,
            }
        return {"reply": reply[:4000], "provider": "groq", "requires_auth": False}


def _asks_for_protected_action(message: str) -> bool:
    text = message.lower()
    verbs = ("run", "execute", "deploy", "publish", "delete", "modify", "change", "push", "approve",
             "submit", "start", "launch", "create", "audit", "monitor", "scan", "crawl", "analyze")
    targets = ("workflow", "task", "site", "website", "database", "production", "repo", "repository", "account")
    return any(verb in text for verb in verbs) and any(target in text for target in targets)


def validate_json(text: str) -> dict:
    """Parse and pretty-print bounded JSON without evaluating its contents."""
    def reject_constant(_value):
        raise ValueError("non-standard JSON constant")

    value = json.loads(text, parse_constant=reject_constant)
    return {"valid": True, "formatted": json.dumps(value, ensure_ascii=False, indent=2),
            "kind": type(value).__name__}


def validate_url_syntax(text: str) -> dict:
    """Check URL syntax only; this does not fetch the target or prove ownership."""
    try:
        candidate = urlsplit(text.strip())
        valid = (candidate.scheme in ("http", "https") and bool(candidate.hostname)
                 and not candidate.username and not candidate.password and candidate.port != 0)
    except ValueError:
        candidate = None
        valid = False
    return {"valid": valid, "host": candidate.hostname if valid and candidate else None,
            "note": "Syntax check only; the target was not contacted and ownership was not verified."}


class PublicRateLimiter:
    """Per-process anonymous request cap with hashed client identifiers."""

    def __init__(self, limit: int = 12, window_seconds: int = 60):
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
