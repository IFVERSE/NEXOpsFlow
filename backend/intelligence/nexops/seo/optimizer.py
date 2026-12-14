"""Validation and provenance for operator-selected GSC SEO optimization candidates."""
from __future__ import annotations

import ipaddress
import math
from urllib.parse import urlsplit, urlunsplit

from ..content_gap import opportunity_score, operator_opportunity_components


def _metric(value: str, label: str, *, maximum: float = 1_000_000_000_000) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"Enter a valid {label} from the Search Console row.") from None
    if not math.isfinite(number) or not 0 <= number <= maximum:
        raise ValueError(f"Enter a valid {label} from the Search Console row.")
    return number


def validate_candidate(inputs: dict) -> dict:
    """Require separate operator-selected query/page rows; never infer they are joined."""
    target = str(inputs.get("target_url", "")).strip()
    parts = urlsplit(target)
    host = (parts.hostname or "").lower()
    try:
        port = parts.port
    except ValueError:
        raise ValueError("Target URL must be a public HTTPS page without credentials or a fragment.") from None
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        ip = None
    if (parts.scheme != "https" or not host or not host.isascii() or parts.username or parts.password
            or port not in (None, 443) or parts.fragment or host.endswith((".local", ".internal", ".localhost"))
            or (ip is not None and not ip.is_global)):
        raise ValueError("Target URL must be a public HTTPS page without credentials or a fragment.")
    query = str(inputs.get("primary_query", "")).strip()
    if not query or len(query) > 256:
        raise ValueError("Provide one primary search query of at most 256 characters.")
    query_impressions = _metric(inputs.get("query_impressions"), "query impression count")
    query_position = _metric(inputs.get("query_position"), "query average position")
    page_impressions = _metric(inputs.get("page_impressions"), "page impression count")
    page_position = _metric(inputs.get("page_position"), "page average position")
    if not query_impressions.is_integer() or not page_impressions.is_integer():
        raise ValueError("Search Console impression counts must be whole numbers.")
    if query_impressions < 30 or not 4 <= query_position <= 15:
        raise ValueError("Only query rows with at least 30 impressions and average position 4–15 advance to optimization.")
    if page_impressions < 100 or not 4 <= page_position <= 15:
        raise ValueError("Only page rows with at least 100 impressions and average position 4–15 advance to optimization.")
    query_ctr = _metric(inputs.get("query_ctr"), "query CTR", maximum=100)
    page_ctr = _metric(inputs.get("page_ctr"), "page CTR", maximum=100)
    components = operator_opportunity_components(inputs.get("opportunity_components", {}))
    score = opportunity_score(components)
    if score["status"] != "complete":
        raise ValueError("All five opportunity components are required; missing evidence is not treated as zero.")
    if score["score"] < 70:
        raise ValueError(f"Opportunity score {score['score']}/100 is below the 70/100 advancement threshold.")
    return {
        "target_url": urlunsplit(("https", parts.netloc.lower(), parts.path or "/", parts.query, "")),
        "primary_query": query,
        "query_metrics": {"impressions": int(query_impressions), "average_position": query_position, "ctr_percent": query_ctr},
        "page_metrics": {"impressions": int(page_impressions), "average_position": page_position, "ctr_percent": page_ctr},
        "verification": "unverified operator-entered values from uploaded Search Console exports",
        "query_page_attribution": "operator-selected target pairing; separate query and page exports do not establish attribution",
        "opportunity_score": score,
        "advancement_threshold": 70,
    }
