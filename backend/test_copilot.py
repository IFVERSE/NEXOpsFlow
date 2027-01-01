import asyncio

import pytest

from copilot import PublicCopilot, PublicRateLimiter, validate_json, validate_url_syntax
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


def test_public_chat_fails_closed_when_provider_is_disabled_or_empty():
    class Disabled:
        provider = "groq"
        enabled = False

    disabled = asyncio.run(PublicCopilot(Disabled()).answer("Explain approvals."))
    empty = asyncio.run(PublicCopilot(FakeGroq("")).answer("Explain approvals."))
    assert disabled["provider"] == "unavailable"
    assert "temporarily unavailable" in disabled["reply"]
    assert empty["provider"] == "unavailable"
    assert "could not reach" in empty["reply"]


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
