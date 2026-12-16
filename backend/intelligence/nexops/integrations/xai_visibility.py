from __future__ import annotations

import hashlib
import os
from datetime import datetime, timezone

import httpx
from pydantic import BaseModel, Field, field_validator


class VisibilityInput(BaseModel):
    prompt: str = Field(min_length=5, max_length=1200)
    brand_names: list[str] = Field(default_factory=list, max_length=10)
    region: str = Field(default="", max_length=80)
    language: str = Field(default="", max_length=40)

    @field_validator("brand_names")
    @classmethod
    def clean_brands(cls, values):
        return [value.strip()[:100] for value in values if value.strip()]


class VisibilityOutput(BaseModel):
    id: str
    prompt: str
    provider: str
    model: str
    observed_at: str
    query_config: dict
    response: str
    cited_urls: list[str]
    mentioned_brands: list[dict]
    evidence: list[dict]
    provider_usage: dict = Field(default_factory=dict)
    repeat_group: str
    observation_number: int
    limitations: list[str]


def _response_text_and_citations(envelope: dict) -> tuple[str, list[dict]]:
    texts, citations = [], []
    for item in envelope.get("output", []):
        for part in item.get("content", []) if isinstance(item.get("content"), list) else []:
            if part.get("type") in ("output_text", "text") and isinstance(part.get("text"), str):
                texts.append(part["text"])
                for annotation in part.get("annotations", []):
                    if annotation.get("type") == "url_citation" and annotation.get("url", "").startswith("https://"):
                        citations.append({"url": annotation["url"], "title": annotation.get("title", ""),
                                          "start_index": annotation.get("start_index"), "end_index": annotation.get("end_index")})
    for citation in envelope.get("citations", []) if isinstance(envelope.get("citations"), list) else []:
        url = citation if isinstance(citation, str) else citation.get("url", "") if isinstance(citation, dict) else ""
        if isinstance(url, str) and url.startswith("https://"):
            citations.append({"url": url, "title": citation.get("title", "") if isinstance(citation, dict) else "",
                              "start_index": None, "end_index": None})
    return "\n".join(texts).strip(), citations


async def observe_visibility(prompt: str, brand_names: list[str] | None = None,
                             region: str = "", language: str = "") -> dict:
    key = os.getenv("XAI_API_KEY")
    if not key:
        raise RuntimeError("xAI API is not configured")
    model = os.getenv("XAI_VISIBILITY_MODEL") or os.getenv("XAI_MODEL") or "grok-4.7"
    web_search = {"type": "web_search"}
    if region:
        web_search["user_location"] = {"type": "approximate", "region": region}
    query_config = {"request": {"model": model, "tools": [web_search],
                                "max_output_tokens": 1600, "store": False},
                    "operator_context": {"region_hint": region, "language_hint": language,
                                         "region_sent_to_provider": bool(region),
                                         "language_sent_to_provider": False},
                    "source": "xAI Responses API web_search"}
    async with httpx.AsyncClient(timeout=60, follow_redirects=False) as client:
        response = await client.post("https://api.x.ai/v1/responses", headers={"Authorization": f"Bearer {key}"},
                                     json={"model": model, "store": False, "max_output_tokens": 1600,
                                           "tools": [web_search],
                                           "input": [{"role": "user", "content": prompt[:1200]}]})
    response.raise_for_status()
    envelope = response.json()
    text, citations = _response_text_and_citations(envelope)
    if not text:
        raise ValueError("provider returned no text response")
    import uuid
    observed = datetime.now(timezone.utc).isoformat()
    repeat_group = hashlib.sha256((prompt.strip().casefold() + str(query_config)).encode()).hexdigest()
    evidence = [{"url": item["url"], "title": item["title"], "observation": observed,
                 "citation_label": item.get("title", ""),
                 "excerpt": text[item["start_index"]:item["end_index"]]
                 if isinstance(item.get("start_index"), int) and isinstance(item.get("end_index"), int)
                 and 0 <= item["start_index"] < item["end_index"] <= len(text) else None}
                for item in citations]
    brands = []
    for brand in (brand_names or []):
        pos = text.casefold().find(brand.casefold())
        if pos >= 0:
            brands.append({"name": brand, "mentioned": True, "evidence": text[max(0, pos - 100):pos + len(brand) + 180]})
        else:
            brands.append({"name": brand, "mentioned": False, "evidence": "No matching text found in this response."})
    return VisibilityOutput(id="aivis_" + uuid.uuid4().hex[:12], prompt=prompt, provider="Grok (xAI API with web search)",
                            model=envelope.get("model") or model, observed_at=observed, query_config=query_config, response=text,
                            cited_urls=sorted({item["url"] for item in citations}), mentioned_brands=brands,
                            evidence=evidence, provider_usage=envelope.get("usage", {}).get("server_side_tool_usage_details", {}),
                            repeat_group=repeat_group, observation_number=0,
                            limitations=["One provider API observation; it does not represent all answer engines or consumer interfaces.",
                                         "Responses may vary by model, time, region, and search results; this is not a guaranteed ranking or share-of-voice metric.",
                                         "Only citations returned by the provider are recorded; llms.txt does not guarantee indexing or citations."]
                            ).model_dump()
