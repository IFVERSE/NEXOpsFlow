"""Turn a crawl into prioritised findings, and compare two audits.

priority = severity x (0.4 + 0.6 x reach) x confidence / effort; critical findings always rank first
"""
from __future__ import annotations
from collections import defaultdict
from ..knowledge import DEPRECATED_SCHEMA

SEVERITY = {"critical": 10, "high": 6, "medium": 3, "low": 1}
# code: (severity, effort 1-5, explanation, recommendation)
CATALOG = {
    "http_error": ("critical", 2, "Page returns an error status.", "Restore the page or 301 it, and remove internal links to it."),
    "noindex": ("critical", 1, "Page tells search engines not to index it.", "Remove noindex if this page should be searchable."),
    "js_shell": ("high", 4, "Little text in the raw HTML; content appears to need JavaScript.", "Server-render or pre-render the main content (e.g. Next.js SSR/SSG)."),
    "js_dependent": ("medium", 4, "Content only appears after JavaScript runs.", "Server-render it so every crawler sees it on first load."),
    "missing_title": ("high", 1, "No <title>.", "Add a unique, descriptive title."),
    "duplicate_title": ("medium", 2, "Same title used on several pages.", "Write a distinct title per page."),
    "title_length": ("low", 1, "Title is very short or likely to be truncated.", "Aim for roughly 30-60 characters."),
    "missing_description": ("medium", 1, "No meta description.", "Add a page-specific summary."),
    "duplicate_description": ("low", 2, "Same description on several pages.", "Write a distinct description per page."),
    "h1": ("medium", 1, "Page has no H1, or more than one.", "Use one H1 that states the page topic."),
    "missing_canonical": ("medium", 1, "No canonical URL.", "Add a self-referencing canonical."),
    "canonical_elsewhere": ("low", 1, "Canonical points to another URL.", "Confirm this is intentional."),
    "thin_content": ("medium", 4, "Fewer than 150 words of main text.", "Expand with genuinely useful content, or consolidate."),
    "images_alt": ("low", 1, "Images without an alt attribute.", "Describe informative images; use alt=\"\" for decorative ones."),
    "redirect_chain": ("medium", 1, "More than one redirect before the page.", "Link and redirect straight to the final URL."),
    "bad_jsonld": ("medium", 2, "Invalid JSON-LD.", "Fix the JSON syntax."),
    "deprecated_schema": ("low", 1, "Markup type no longer produces a Google rich result.", "Do not expect a SERP feature from it."),
    "missing_viewport": ("high", 1, "No viewport meta tag.", "Add width=device-width, initial-scale=1."),
    "missing_lang": ("low", 1, "No language attribute on <html>.", "Set lang."),
    "slow_response": ("medium", 3, "Server took over 1.5s from the audit machine.", "Cache, or check server performance. Confirm with field data."),
    "orphan": ("medium", 2, "In the sitemap but no crawled page links to it.", "Add an internal link."),
    "not_in_sitemap": ("low", 1, "Indexable page missing from the sitemap.", "Add it to the sitemap."),
    "no_sitemap": ("high", 1, "No readable XML sitemap.", "Publish sitemap.xml and reference it in robots.txt."),
    "no_robots": ("low", 1, "No robots.txt.", "Add one that references the sitemap."),
}

def diagnose(crawl: dict, success_rates: dict | None = None,
             impact: dict | None = None, weights: dict | None = None) -> list[dict]:
    severity = {**SEVERITY, **(weights or {})}
    pages, hits = crawl["pages"], defaultdict(set)
    confidence: dict[str, float] = {"slow_response": 0.5, "js_shell": 0.7, "thin_content": 0.7}
    inbound = {l for u, p in pages.items() for l in p.get("links", []) if l != u}
    titles, descs = defaultdict(set), defaultdict(set)
    sitemap = set(crawl["sitemap_urls"])
    for url, p in pages.items():
        if p["status"] == 0 or p["status"] >= 400:
            hits["http_error"].add(url)
            continue
        if len(p.get("chain", [])) > 1:
            hits["redirect_chain"].add(url)
        if "title" not in p or p.get("final", url) != url:
            continue                       # not HTML, or a redirect source
        noindex = "noindex" in p["robots"] + p.get("x_robots", "")
        checks = {
            "noindex": noindex, "missing_title": not p["title"],
            "title_length": bool(p["title"]) and not 15 <= len(p["title"]) <= 65,
            "missing_description": not p["description"], "h1": len(p["h1"]) != 1,
            "missing_canonical": not p["canonical"],
            "canonical_elsewhere": bool(p["canonical"]) and p["canonical"] != url and
                not (url == crawl["origin"] + "/" and p["canonical"] == crawl["origin"]),
            "js_shell": p["words"] < 50 and not p.get("links") and (p.get("scripted") or p["has_root_app"]),
            "js_dependent": p.get("rendered", False) and p.get("raw_words", 99) < 50 <= p["words"],
            "thin_content": p["words"] < 150 and not (p["words"] < 50 and p["has_root_app"]),
            "images_alt": p["images_missing_alt"] > 0, "bad_jsonld": p["bad_jsonld"] > 0,
            "deprecated_schema": any(t in DEPRECATED_SCHEMA for t in p["schema"]),
            "missing_viewport": not p["viewport"], "missing_lang": not p["lang"],
            "slow_response": p.get("ms", 0) > 1500,
            "orphan": url in sitemap and url not in inbound and url != crawl["start"],
            "not_in_sitemap": crawl["sitemap_ok"] and not noindex and url not in sitemap,
        }
        for code, bad in checks.items():
            if bad:
                hits[code].add(url)
        if p["title"]:
            titles[p["title"]].add(url)
        if p["description"]:
            descs[p["description"]].add(url)
    for code, groups in (("duplicate_title", titles), ("duplicate_description", descs)):
        for urls in groups.values():
            if len(urls) > 1:
                hits[code] |= urls
    if not crawl["sitemap_ok"]:
        hits["no_sitemap"].add(crawl["origin"] + "/sitemap.xml")
    if not crawl["robots_ok"]:
        hits["no_robots"].add(crawl["origin"] + "/robots.txt")

    total = max(len(pages), 1)
    out = []
    for code, urls in hits.items():
        sev, effort, why, fix = CATALOG[code]
        conf = confidence.get(code, 0.95)
        rate = (success_rates or {}).get(code)
        if rate is not None:
            conf = round(conf * (0.5 + 0.5 * rate), 2)       # learn from verified outcomes
        reach = 1.0 if code in ("no_sitemap", "no_robots") else min(len(urls) / total, 1)
        out.append({"code": code, "severity": sev, "effort": effort, "urls": sorted(urls), "explanation": why,
                    "recommendation": fix, "confidence": conf,
                    "impact": (impact or {}).get(code, {}).get("multiplier", 1.0),
                    "verification": "unverified without rendering" if code == "js_shell" else "observed in raw HTML or response",
                    "priority": round(severity[sev] * (0.4 + 0.6 * reach) * conf / effort
                                      * (impact or {}).get(code, {}).get("multiplier", 1.0), 2)})
    return sorted(out, key=lambda f: (f["severity"] != "critical", -f["priority"], f["code"]))

def compare(before: list[dict], after: list[dict], checked: set[str]) -> dict:
    """A finding only counts as resolved on URLs that were actually re-checked."""
    b = {(f["code"], u) for f in before for u in f["urls"]}
    a = {(f["code"], u) for f in after for u in f["urls"]}
    gone = b - a
    site_level = {"no_sitemap", "no_robots"}
    resolved = {(c, u) for c, u in gone if u in checked or c in site_level}
    fmt = lambda s: [{"code": c, "url": u} for c, u in sorted(s)]
    return {"resolved": fmt(resolved), "unverified": fmt(gone - resolved), "remaining": fmt(a & b), "new": fmt(a - b)}
