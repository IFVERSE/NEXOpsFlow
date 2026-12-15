import asyncio

import pytest

from nexops.integrations.crux import CruxInput, query_crux
from nexops.integrations.xai_visibility import _response_text_and_citations


def test_crux_input_rejects_private_hosts_and_bad_form_factor():
    with pytest.raises(ValueError): CruxInput(url="https://127.0.0.1/page")
    with pytest.raises(ValueError): CruxInput(url="https://example.com/page", form_factor="LAPTOP")
    assert CruxInput(url="https://example.com/page", form_factor="PHONE").form_factor == "PHONE"


def test_xai_parser_keeps_provider_annotation_offsets_and_top_level_citations():
    text, citations = _response_text_and_citations({
        "output": [{"type": "message", "content": [{"type": "output_text", "text": "Answer [1](https://a.example)",
                     "annotations": [{"type": "url_citation", "url": "https://a.example", "title": "1",
                                      "start_index": 7, "end_index": 29}]}]}],
        "citations": ["https://b.example"]})
    assert text == "Answer [1](https://a.example)"
    assert [item["url"] for item in citations] == ["https://a.example", "https://b.example"]
    assert citations[0]["start_index"] == 7


def test_crux_query_records_query_config_and_no_record(monkeypatch):
    class Response:
        status_code = 404
        def raise_for_status(self): raise AssertionError("404 is handled as no record")
    class Client:
        def __init__(self, **kwargs): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *args): pass
        async def post(self, url, params, json):
            assert url.endswith("/v1/records:queryRecord")
            assert params["key"] == "test-key"
            assert json == {"url": "https://example.com/page", "formFactor": "PHONE"}
            return Response()
    monkeypatch.setenv("CRUX_API_KEY", "test-key")
    monkeypatch.setattr("nexops.integrations.crux.httpx.AsyncClient", Client)
    result = asyncio.run(query_crux("https://example.com/page", "PHONE"))
    assert result["record_returned"] is False
    assert result["eligibility"] == "unknown"
    assert result["query_config"]["form_factor"] == "PHONE"


def test_crux_query_requires_server_key(monkeypatch):
    monkeypatch.delenv("CRUX_API_KEY", raising=False)
    with pytest.raises(RuntimeError, match="not configured"):
        asyncio.run(query_crux("https://example.com/page"))
