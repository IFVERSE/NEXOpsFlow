"""Input validation and originality checks for competitor-informed content workflows.

Competitor page text is used transiently for pattern extraction. Only source URLs,
abstract patterns and one-way phrase fingerprints are retained in the workflow.
"""
from __future__ import annotations

import hashlib
import ipaddress
import json
import re
from urllib.parse import urlsplit, urlunsplit
from urllib.robotparser import RobotFileParser

from .seo import keywords
from .seo.net import UA, fetch


def competitor_urls(value: str) -> list[str]:
    urls = []
    for raw in re.split(r"[\s,]+", value.strip()):
        if not raw:
            continue
        parts = urlsplit(raw)
        try:
            ip = ipaddress.ip_address(parts.hostname or "")
        except ValueError:
            ip = None
        if (parts.scheme != "https" or not parts.hostname or parts.username or parts.password
                or parts.port not in (None, 443) or parts.fragment or not parts.hostname.isascii()
                or "." not in parts.hostname or parts.hostname.endswith((".local", ".internal", ".localhost"))
                or (ip is not None and not ip.is_global)):
            raise ValueError("Competitor sources must be public HTTPS article URLs.")
        url = urlunsplit(("https", parts.netloc.lower(), parts.path or "/", parts.query, ""))
        if url not in urls:
            urls.append(url)
    if not 3 <= len(urls) <= 5:
        raise ValueError("Add 3 to 5 unique competitor article URLs.")
    return urls


def parse_model_json(value: str | None, stage: str) -> dict:
    if not value:
        raise RuntimeError(f"The configured language model did not return a {stage}.")
    text = value.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.I)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end <= start:
        raise RuntimeError(f"The language model returned an unreadable {stage}; no draft was approved.")
    try:
        result = json.loads(text[start:end + 1])
    except (json.JSONDecodeError, TypeError):
        raise RuntimeError(f"The language model returned an unreadable {stage}; no draft was approved.") from None
    if not isinstance(result, dict):
        raise RuntimeError(f"The language model returned an invalid {stage}.")
    return result


def text_list(value, *, maximum: int = 12, length: int = 240) -> list[str]:
    if not isinstance(value, list):
        return []
    return [item.strip()[:length] for item in value if isinstance(item, str) and item.strip()][:maximum]


def phrase_fingerprints(text: str, limit: int = 450) -> list[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    phrases = [" ".join(words[i:i + 5]) for i in range(max(0, len(words) - 4))]
    if len(phrases) > limit:
        phrases = [phrases[round(i * (len(phrases) - 1) / (limit - 1))] for i in range(limit)]
    return sorted({hashlib.sha256(phrase.encode()).hexdigest() for phrase in phrases})


def source_overlap(draft: str, fingerprints: list[list[str]]) -> float:
    words = re.findall(r"[a-z0-9]+", draft.lower())
    phrases = [" ".join(words[i:i + 5]) for i in range(max(0, len(words) - 4))]
    if not phrases:
        return 0.0
    source = set().union(*(set(items) for items in fingerprints)) if fingerprints else set()
    matches = sum(hashlib.sha256(phrase.encode()).hexdigest() in source for phrase in phrases)
    return round(matches / len(phrases), 4)


def first_party_search_signals(csv_text: str) -> list[dict]:
    if not csv_text.strip():
        return []
    rows = keywords.parse_csv(csv_text)
    if not rows:
        raise ValueError("Search Console CSV contains no query rows")
    return [{key: row[key] for key in ("query", "clicks", "impressions", "position", "page")}
            for row in sorted(rows, key=lambda item: item["impressions"], reverse=True)[:12]]


OPPORTUNITY_WEIGHTS = {"search_demand": 0.35, "trend_velocity": 0.25, "ranking_gap": 0.20,
                       "business_relevance": 0.10, "competition_ease": 0.10}


def opportunity_score(components: dict) -> dict:
    """Apply the agreed weighted score only when all five 0–100 signals exist.

    Missing evidence stays unavailable; it is never treated as zero or imputed.
    Each component can be {score, source, verification} or a numeric operator value.
    """
    normalized = {}
    for name, weight in OPPORTUNITY_WEIGHTS.items():
        raw = components.get(name)
        if isinstance(raw, dict):
            score, source, verification = raw.get("score"), raw.get("source", "unspecified"), raw.get("verification", "unverified")
        else:
            score, source, verification = raw, "operator", "unverified"
        valid = isinstance(score, (int, float)) and not isinstance(score, bool) and 0 <= score <= 100
        normalized[name] = {"weight": weight, "score": float(score) if valid else None,
                            "source": str(source)[:120], "verification": str(verification)[:40]}
    complete = all(component["score"] is not None for component in normalized.values())
    return {"score": round(sum(v["weight"] * v["score"] for v in normalized.values()), 1) if complete else None,
            "status": "complete" if complete else "insufficient evidence",
            "available_components": sum(v["score"] is not None for v in normalized.values()),
            "required_components": len(OPPORTUNITY_WEIGHTS), "components": normalized,
            "formula": "0.35 × Search Demand + 0.25 × Trend Velocity + 0.20 × Ranking Gap + 0.10 × Business Relevance + 0.10 × Competition Ease"}


def operator_opportunity_components(value) -> dict:
    """Normalize user-entered component values; client claims cannot mark them verified."""
    if not isinstance(value, dict):
        return {}
    normalized = {}
    for name in OPPORTUNITY_WEIGHTS:
        raw = value.get(name)
        score = raw.get("score") if isinstance(raw, dict) else raw
        if isinstance(score, (int, float)) and not isinstance(score, bool) and 0 <= score <= 100:
            normalized[name] = {"score": float(score), "source": "operator-supplied; provider not connected",
                                "verification": "unverified"}
    return normalized


def robots_aware_fetcher(base_fetch=fetch):
    """Check each host's robots policy before the page request and every redirect hop."""
    policies: dict[str, RobotFileParser] = {}

    async def check(url: str) -> None:
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc}"
        if parts.path.rstrip("/").lower() == "/robots.txt":
            return
        if origin not in policies:
            response = await base_fetch(origin + "/robots.txt")
            if response.status not in (200, 404):
                raise PermissionError("robots.txt could not be checked; source fetch was stopped")
            parser = RobotFileParser()
            parser.parse(response.text.splitlines() if response.status == 200 else [])
            policies[origin] = parser
        if not policies[origin].can_fetch(UA, url):
            raise PermissionError("source disallows this page in robots.txt")

    async def safe_fetch(url: str, **kwargs):
        return await base_fetch(url, validate_url=check, **kwargs)

    safe_fetch.__nexops_robots_aware__ = True
    return safe_fetch
