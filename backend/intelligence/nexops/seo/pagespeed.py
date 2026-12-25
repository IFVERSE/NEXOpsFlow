"""Google PageSpeed Insights (live, attributed). Set PAGESPEED_API_KEY for reliable quota."""
from __future__ import annotations
import datetime as dt, os
import httpx

async def pagespeed(url: str) -> dict:
    params = {"url": url, "strategy": "mobile", "category": "performance"}
    if os.getenv("PAGESPEED_API_KEY"):
        params["key"] = os.environ["PAGESPEED_API_KEY"]
    try:
        async with httpx.AsyncClient(timeout=60) as c:
            r = await c.get("https://www.googleapis.com/pagespeedonline/v5/runPagespeed", params=params)
        if r.status_code != 200:
            return {"available": False, "reason": f"PageSpeed API returned HTTP {r.status_code}"}
        d = r.json()
        field = d.get("loadingExperience", {}).get("metrics", {})
        pick = lambda k: field.get(k, {}).get("percentile")
        cls = pick("CUMULATIVE_LAYOUT_SHIFT_SCORE")
        score = d.get("lighthouseResult", {}).get("categories", {}).get("performance", {}).get("score")
        lighthouse = d.get("lighthouseResult", {})
        audits = lighthouse.get("audits", {})
        rendered_evidence = {}
        for key in ("largest-contentful-paint", "interactive", "total-blocking-time", "cumulative-layout-shift",
                    "server-response-time", "render-blocking-resources", "viewport"):
            audit = audits.get(key)
            if isinstance(audit, dict):
                rendered_evidence[key] = {"score": audit.get("score"), "display_value": audit.get("displayValue"),
                                          "title": audit.get("title")}
        return {"available": True, "source": "Google PageSpeed Insights",
                "fetched": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
                "lab_score": None if score is None else round(score * 100),
                "rendered_audit_evidence": rendered_evidence,
                "field": {"lcp_ms": pick("LARGEST_CONTENTFUL_PAINT_MS"), "inp_ms": pick("INTERACTION_TO_NEXT_PAINT"),
                          "cls": None if cls is None else cls / 100}}
    except (httpx.HTTPError, ValueError) as e:
        return {"available": False, "reason": type(e).__name__}   # never fabricate
