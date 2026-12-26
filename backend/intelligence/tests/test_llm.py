import asyncio

from nexops.llm import LLM


def test_xai_responses_api_is_used_with_storage_disabled(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "xai")
    monkeypatch.setenv("LLM_ALLOW_PAID", "1")
    monkeypatch.setenv("XAI_API_KEY", "test-xai-key")
    monkeypatch.setenv("XAI_MODEL", "grok-test")
    monkeypatch.delenv("GROQ_API_KEY", raising=False)

    calls = []

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"output": [{"type": "message", "content": [
                {"type": "output_text", "text": "Draft for human review."},
            ]}]}

    class Client:
        def __init__(self, **kwargs):
            assert kwargs["timeout"] == 30

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def post(self, url, headers, json):
            calls.append((url, headers, json))
            return Response()

    monkeypatch.setattr("nexops.llm.httpx.AsyncClient", Client)
    llm = LLM()
    result = asyncio.run(llm.complete("System instruction", {"topic": "Example"}))

    assert result == "Draft for human review."
    url, headers, body = calls[0]
    assert url == "https://api.x.ai/v1/responses"
    assert headers["Authorization"] == "Bearer test-xai-key"
    assert body["model"] == "grok-test"
    assert body["store"] is False


def test_xai_provider_without_key_fails_closed(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "xai")
    monkeypatch.delenv("XAI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    assert not LLM().enabled


def test_local_ollama_needs_no_api_key_and_uses_openai_compatible_endpoint(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "ollama")
    monkeypatch.setenv("LLM_MODEL", "local-test-model")
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("XAI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)

    calls = []

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"choices": [{"message": {"content": "Local draft for human review."}}]}

    class Client:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def post(self, url, headers, json):
            calls.append((url, headers, json))
            return Response()

    monkeypatch.setattr("nexops.llm.httpx.AsyncClient", Client)
    llm = LLM()
    assert llm.enabled
    assert llm.display_name == "local Ollama model"
    assert asyncio.run(llm.complete("System instruction", {"topic": "Example"})) == "Local draft for human review."

    url, headers, body = calls[0]
    assert url == "http://127.0.0.1:11434/v1/chat/completions"
    assert headers == {}
    assert body["model"] == "local-test-model"


def test_explicit_grok_selection_does_not_silently_use_another_provider(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "grok")
    monkeypatch.delenv("XAI_API_KEY", raising=False)
    monkeypatch.setenv("GROQ_API_KEY", "must-not-be-used")

    assert not LLM().enabled


def test_explicit_groq_selection_uses_groq_key(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("LLM_ALLOW_PAID", "1")
    monkeypatch.setenv("GROQ_API_KEY", "test-groq-key")
    monkeypatch.setenv("XAI_API_KEY", "must-not-be-used")

    llm = LLM()
    assert llm.enabled
    assert llm.display_name == "Groq"
    assert llm.key == "test-groq-key"
    assert llm.url == "https://api.groq.com/openai/v1"


def test_hosted_provider_requires_explicit_cost_opt_in(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "unused-test-key")
    monkeypatch.delenv("LLM_ALLOW_PAID", raising=False)

    assert not LLM().enabled


def test_credentials_alone_do_not_enable_a_hosted_model(monkeypatch):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    monkeypatch.setenv("AI_PROVIDER", "groq")
    monkeypatch.setenv("GROQ_API_KEY", "unused-test-key")
    monkeypatch.setenv("XAI_API_KEY", "unused-test-key")
    monkeypatch.setenv("LLM_API_KEY", "unused-test-key")

    llm = LLM()
    assert not llm.enabled
    assert llm.display_name == "no model (deterministic mode)"
