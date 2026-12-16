import asyncio

from nexops.llm import LLM


def test_xai_responses_api_is_used_with_storage_disabled(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "xai")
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
