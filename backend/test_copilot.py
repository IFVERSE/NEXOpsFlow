import asyncio

from copilot import PublicCopilot, PublicRateLimiter, validate_json, validate_url_syntax


class FakeGroq:
    provider = "groq"
    enabled = True

    async def complete(self, system, data):
        assert "no tools" in system
        assert set(data) == {"visitor_message"}
        return "NEXOpsFlow helps teams manage reviewed workflows."


def test_public_copilot_uses_groq_brain_for_product_questions():
    result = asyncio.run(PublicCopilot(FakeGroq()).answer("What does NEXOpsFlow do?"))
    assert result == {
        "reply": "NEXOpsFlow helps teams manage reviewed workflows.",
        "provider": "groq", "requires_auth": False,
    }


def test_public_copilot_routes_protected_request_to_workspace_without_executing():
    result = asyncio.run(PublicCopilot(FakeGroq()).answer("Please submit a workflow to deploy my website."))
    assert result["provider"] == "restricted"
    assert result["requires_auth"] is True
    assert "submit" not in result


def test_public_copilot_fails_closed_when_groq_is_not_enabled():
    class Disabled:
        provider = "groq"
        enabled = False

    result = asyncio.run(PublicCopilot(Disabled()).answer("Explain approvals."))
    assert result["provider"] == "unavailable"
    assert "temporarily unavailable" in result["reply"]


def test_json_quick_check_only_parses_and_formats_data():
    result = validate_json('{"ok":true,"items":[1,2]}')
    assert result["valid"] is True
    assert result["kind"] == "dict"
    assert '"items": [' in result["formatted"]
    try:
        validate_json("NaN")
        assert False, "non-standard JSON constants must be rejected"
    except ValueError:
        pass


def test_url_quick_check_does_not_claim_ownership_or_contact_target():
    result = validate_url_syntax("https://example.com/path")
    assert result["valid"] is True
    assert result["host"] == "example.com"
    assert "not verified" in result["note"]
    assert validate_url_syntax("file:///etc/passwd")["valid"] is False
    assert validate_url_syntax("https://example.com:65536")["valid"] is False
    assert validate_url_syntax("https://[bad")["valid"] is False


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
