import asyncio

import pytest

from copilot import (PublicCopilot, PublicRateLimiter, deterministic_public_answer,
                     deterministic_workspace_answer, validate_json, validate_url_syntax)
from intelligence.nexops.llm import LLM


class FakeGroq:
    provider = "groq"
    enabled = True

    def __init__(self, reply="NEXOpsFlow helps teams manage reviewed workflows."):
        self.reply = reply
        self.calls = []

    async def complete(self, system, data):
        self.calls.append((system, data))
        return self.reply


def test_public_chat_calls_groq_with_public_no_tools_prompt():
    provider = FakeGroq()
    result = asyncio.run(PublicCopilot(provider).answer("What does NEXOpsFlow do?"))
    assert result == {"reply": "NEXOpsFlow helps teams manage reviewed workflows.", "provider": "groq"}
    assert "no tools, workspace access" in provider.calls[0][0]
    assert provider.calls[0][1] == {"visitor_message": "What does NEXOpsFlow do?"}


def test_public_chat_never_treats_intent_text_as_authorization_or_execution():
    provider = FakeGroq("I cannot access or execute your workflow. Sign in with the correct role.")
    result = asyncio.run(PublicCopilot(provider).answer("Please deploy my website now."))
    assert result["provider"] == "groq"
    assert "cannot" in result["reply"]
    assert "request_draft" not in result
    assert "requires_auth" not in result
    assert len(provider.calls) == 1


def test_public_chat_rejects_credential_like_input_before_provider():
    provider = FakeGroq()
    result = asyncio.run(PublicCopilot(provider).answer("GROQ_API_KEY=gsk_1234567890abcdefghijk"))
    assert result["provider"] == "restricted"
    assert "remove" in result["reply"]
    assert provider.calls == []


def test_public_chat_falls_back_when_provider_is_disabled_or_empty():
    class Disabled:
        provider = "disabled"
        enabled = False

    disabled = asyncio.run(PublicCopilot(Disabled()).answer("Explain approvals."))
    empty = asyncio.run(PublicCopilot(FakeGroq("")).answer("Explain approvals."))
    assert disabled["provider"] == "deterministic"
    assert empty["provider"] == "deterministic"
    assert "required workspace permission" in disabled["reply"]
    assert "required workspace permission" in empty["reply"]


def test_public_chat_falls_back_after_provider_exception():
    class BrokenProvider:
        provider = "groq"
        enabled = True

        async def complete(self, *_args):
            raise RuntimeError("provider unavailable")

    result = asyncio.run(PublicCopilot(BrokenProvider()).answer("How do approvals work?"))
    assert result["provider"] == "deterministic"
    assert "required workspace permission" in result["reply"]


def test_public_chat_fallback_handles_greetings_workflows_and_workspace_actions():
    hello = deterministic_public_answer("Hello")
    workflow = deterministic_public_answer("Explain the workflow lifecycle")
    create = deterministic_public_answer("Please create a website audit")
    assert hello["provider"] == workflow["provider"] == create["provider"] == "deterministic"
    assert "NEXOpsFlow Copilot" in hello["reply"]
    assert "human approvals" in workflow["reply"]
    assert create["requires_auth"] is True


def test_workspace_chat_fallback_uses_only_supplied_workspace_facts():
    requests = [{"id": "req-1", "text": "Audit example.com", "status": "needs_input"}]
    waiting = ["Answer: Which pages are in scope?", "Approve or reject: Publish metadata"]
    reply = deterministic_workspace_answer("What needs my attention?", requests, waiting, [])
    assert "Which pages are in scope?" in reply
    assert "Publish metadata" in reply
    assert "req-1" not in reply


def test_groq_can_run_only_in_explicit_free_tier_mode_without_paid_opt_in(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "fixture-groq-key")
    monkeypatch.setenv("LLM_MODEL", "openai/gpt-oss-120b")
    monkeypatch.delenv("LLM_ALLOW_PAID", raising=False)
    monkeypatch.delenv("GROQ_FREE_TIER_ONLY", raising=False)
    assert not LLM().enabled
    monkeypatch.setenv("GROQ_FREE_TIER_ONLY", "1")
    assert LLM().enabled
    monkeypatch.setenv("LLM_ALLOW_PAID", "1")
    assert not LLM().enabled


def test_provider_output_is_bounded_and_sensitive_values_are_redacted():
    reply = "Use gsk_1234567890abcdefghijk and then continue. " + "x" * 5000
    result = asyncio.run(PublicCopilot(FakeGroq(reply)).answer("Explain the workspace."))
    assert len(result["reply"]) <= 4000
    assert "gsk_1234567890abcdefghijk" not in result["reply"]
    assert "[redacted]" in result["reply"]


def test_json_quick_check_validates_values_and_boundaries():
    result = validate_json('{"ok":true,"items":[1,2]}')
    assert result["valid"] is True
    assert result["kind"] == "dict"
    assert '"items": [' in result["formatted"]
    assert validate_json("null")["kind"] == "NoneType"
    for malformed in ("", "{", "NaN", "Infinity", "undefined", "[1,]"):
        with pytest.raises((ValueError, TypeError)):
            validate_json(malformed)
    with pytest.raises(ValueError):
        validate_json(" " * 12_001)
    assert validate_json('"' + "x" * 11_998 + '"')["valid"] is True


def test_url_check_rejects_invalid_and_credentials_and_accepts_boundaries():
    assert validate_url_syntax("https://example.com/path")["host"] == "example.com"
    assert validate_url_syntax("https://example.com:65535")["valid"] is True
    assert validate_url_syntax("http://example.com:0")["valid"] is True
    for malformed in (
        "", "file:///etc/passwd", "javascript:alert(1)", "https:///missing-host",
        "https://user:password@example.com", "https://example.com:65536",
        "https://example.com/path with spaces", "https://[bad", "https://" + "a" * 2049 + ".com",
    ):
        assert validate_url_syntax(malformed)["valid"] is False, malformed
    assert "not contacted" in validate_url_syntax("https://example.com")["note"]


def test_public_rate_limiter_caps_each_hashed_identity(monkeypatch):
    now = 10.0
    monkeypatch.setattr("copilot.time.monotonic", lambda: now)
    limiter = PublicRateLimiter(limit=2, window_seconds=60)
    assert limiter.allow("visitor-a")
    assert limiter.allow("visitor-a")
    assert not limiter.allow("visitor-a")
    assert limiter.allow("visitor-b")
    now = 71.0
    assert limiter.allow("visitor-a")



def test_llm_disabled_diagnostic_logs_only_presence_flags(monkeypatch, caplog):
    import logging

    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.setenv("LLM_MODEL", "openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_FREE_TIER_ONLY", "1")
    monkeypatch.setenv("LLM_ALLOW_PAID", "0")
    caplog.set_level(logging.WARNING, logger="intelligence.nexops.llm")

    model = LLM()
    assert asyncio.run(model.complete("system", {"visitor_message": "hello"})) is None
    assert "reason=not_enabled" in caplog.text
    assert "key_present=False" in caplog.text
    assert "model_present=True" in caplog.text
    assert "fixture" not in caplog.text


def test_llm_provider_http_error_logs_status_without_response_body(monkeypatch, caplog):
    import logging
    import httpx

    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "private-fixture-secret")
    monkeypatch.setenv("LLM_MODEL", "openai/gpt-oss-120b")
    monkeypatch.setenv("GROQ_FREE_TIER_ONLY", "1")
    monkeypatch.setenv("LLM_ALLOW_PAID", "0")
    caplog.set_level(logging.WARNING, logger="intelligence.nexops.llm")

    class FakeResponse:
        status_code = 401

        def raise_for_status(self):
            request = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")
            response = httpx.Response(401, request=request, text="private provider response")
            raise httpx.HTTPStatusError("provider rejected request", request=request, response=response)

        def json(self):
            return {}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, *args, **kwargs):
            return FakeResponse()

    monkeypatch.setattr("intelligence.nexops.llm.httpx.AsyncClient", FakeClient)
    model = LLM()
    assert asyncio.run(model.complete("system", {"visitor_message": "hello"})) is None
    assert "status_code=401" in caplog.text
    assert "private-fixture-secret" not in caplog.text
    assert "private provider response" not in caplog.text
