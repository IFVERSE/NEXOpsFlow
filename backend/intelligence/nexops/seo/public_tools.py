"""Deterministic, evidence-only tools for anonymous public scans."""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import re
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Literal
from urllib.parse import urlsplit

from .. import content_gap
from ..integrations.crux import query_crux
from . import ai_crawler_access, diagnostics, fixes, keywords, pagespeed
from .crawler import crawl
from .net import UA
from .public_scan import MAX_PAGES, crawl_public_site

ToolStatus = Literal["succeeded", "needs_input", "unavailable", "failed"]
Progress = Callable[[str, str, str], Awaitable[None]]


@dataclass(frozen=True)
class ToolResult:
    id: str
    name: str
    status: ToolStatus
    reason: str
    data: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        return {"id": self.id, "name": self.name, "status": self.status,
                "reason": self.reason, "data": self.data}


@dataclass(frozen=True)
class ToolDefinition:
    id: str
    name: str
    input_schema: dict[str, Any]
    result_schema: dict[str, Any]
    run: Callable[["PublicToolContext"], Awaitable[ToolResult]]


@dataclass
class PublicToolContext:
    url: str
    request_text: str = ""
    competitor_urls: list[str] = field(default_factory=list)
    keyword_csv: str = ""
    skip_competitors: bool = False
    generated_files: dict[str, tuple[str, str]] = field(default_factory=dict)
    _bundle_task: asyncio.Task | None = field(default=None, init=False, repr=False)

    async def site_bundle(self) -> dict[str, Any]:
        if self._bundle_task is None:
            self._bundle_task = asyncio.create_task(crawl_public_site(self.url, max_pages=MAX_PAGES))
        return await self._bundle_task


def _tool_schema(data_properties: dict[str, Any]) -> dict[str, Any]:
    return {"type": "object", "required": ["status", "reason", "data"], "properties": {
        "status": {"type": "string", "enum": ["succeeded", "needs_input", "unavailable", "failed"]},
        "reason": {"type": "string", "minLength": 1},
        "data": {"type": "object", "properties": data_properties},
    }}


def _on_site_data(bundle: dict[str, Any]) -> dict[str, Any]:
    summary = bundle["summary"]
    return {"pages_scanned": summary["pages_scanned"],
            "distinct_headings": summary["on_site_content_coverage"]["distinct_headings"],
            "repeated_headings": summary["on_site_content_coverage"]["repeated_headings"],
            "limitation": summary["on_site_content_coverage"]["limitation"]}


def _finding_impact(finding: dict[str, Any], total_pages: int) -> tuple[str, float]:
    code = finding["code"]
    reach = min(1.0, len(finding.get("urls", [])) / max(total_pages, 1))
    if code in {"no_sitemap", "no_robots"}:
        return "site-wide", 1.0
    if reach >= 0.75:
        return "high", reach
    if reach >= 0.35:
        return "medium", reach
    return "page-level", reach


def _ranked_findings(crawl_data: dict[str, Any], summary: dict[str, Any]) -> list[dict[str, Any]]:
    observed = diagnostics.diagnose(crawl_data)
    results = []
    for item in observed:
        code = item["code"]
        impact, reach = _finding_impact(item, len(crawl_data.get("pages", {})))
        urls = item.get("urls", [])
        js_uncertain = code in {"js_shell", "thin_content"} and any(
            page.get("javascript_may_be_required") for page in summary.get("pages", []) if page.get("url") in urls)
        results.append({
            "id": code + ":" + hashlib.sha256("\n".join(urls).encode()).hexdigest()[:12],
            "code": code,
            "title": item["explanation"],
            "severity": item["severity"],
            "impact": impact,
            "impact_reach": round(reach, 3),
            "effort": item["effort"],
            "confidence": item["confidence"],
            "evidence_url": urls[0] if urls else summary["origin"],
            "evidence_urls": urls,
            "fix": item["recommendation"],
            "priority": item["priority"],
            "verification": "unverified without rendering" if js_uncertain else "observed in raw HTML or response",
        })
    return results


async def _audit(ctx: PublicToolContext) -> ToolResult:
    bundle = await ctx.site_bundle()
    summary = bundle["summary"]
    if not summary["pages_scanned"]:
        return ToolResult("audit", "Site audit", "failed", "No public page returned a readable response.",
                          {"origin": summary["origin"], "pages_scanned": 0})
    return ToolResult("audit", "Site audit", "succeeded", "Findings come from the recorded HTTP responses and parsed raw HTML.",
                      {"summary": summary, "ranked_findings": _ranked_findings(bundle["crawl"], summary)})


def _before_value(code: str, target: str, crawl_data: dict[str, Any]) -> str:
    page = crawl_data.get("pages", {}).get(target, {})
    return {
        "missing_title": page.get("title") or "<title> is missing",
        "h1": " / ".join(page.get("h1", [])) or "<h1> is missing",
        "missing_description": page.get("description") or "meta description is missing",
        "missing_canonical": page.get("canonical") or "canonical link is missing",
        "no_robots": crawl_data.get("robots_text") or "robots.txt was unavailable",
        "no_sitemap": "Sitemap was not found" if not crawl_data.get("sitemap_ok") else "Current sitemap URLs",
        "not_in_sitemap": "URL not present in the recorded sitemap",
    }.get(code, "Current value was not measured by this scan")


async def _seo_files(ctx: PublicToolContext) -> ToolResult:
    bundle = await ctx.site_bundle()
    crawl_data = bundle["crawl"]
    ranked = diagnostics.diagnose(crawl_data)
    proposed = fixes.propose(ranked, crawl_data)
    proposals = []
    for item in proposed:
        fix_id = hashlib.sha256(f"{item['code']}\n{item['target']}\n{item['content']}".encode()).hexdigest()[:20]
        proposals.append({"id": fix_id, "code": item["code"], "target": item["target"],
                          "before": _before_value(item["code"], item["target"], crawl_data),
                          "after": item["content"], "reason": item.get("review_note") or item["code"],
                          "default_selected": False})
    if proposals:
        bundle["files"]["proposed-fixes.json"] = ("application/json", json.dumps(proposals, ensure_ascii=False, indent=2) + "\n")
    if not bundle["files"]:
        return ToolResult("seo_files", "SEO files and fixes", "failed", "No technical file could be built from the recorded scan.")
    ctx.generated_files.update(bundle["files"])
    return ToolResult("seo_files", "SEO files and fixes", "succeeded",
                      "Generated reviewable files from this scan; no website files were changed.",
                      {"files": [{"name": name, "content_type": value[0]} for name, value in bundle["files"].items()],
                       "proposed_fixes": proposals})


async def _speed(ctx: PublicToolContext) -> ToolResult:
    bundle_task = asyncio.create_task(ctx.site_bundle())
    results: dict[str, Any] = {}
    if os.getenv("PAGESPEED_API_KEY"):
        results["pagespeed"] = await pagespeed.pagespeed(ctx.url)
    else:
        results["pagespeed"] = {"available": False, "reason": "PAGESPEED_API_KEY is not configured."}
    if os.getenv("CRUX_API_KEY"):
        try:
            results["crux"] = await query_crux(ctx.url)
        except Exception as error:
            results["crux"] = {"available": False, "reason": f"CrUX query failed ({type(error).__name__})."}
    else:
        results["crux"] = {"available": False, "reason": "CRUX_API_KEY is not configured."}
    bundle = await bundle_task
    results["direct_response_time_ms"] = bundle["summary"].get("response_time_ms")
    results["rendered_audit"] = bool(results.get("pagespeed", {}).get("available"))
    if results["pagespeed"].get("available") or results["crux"].get("record_returned"):
        return ToolResult("speed", "Speed and field data", "succeeded",
                          "Reported only measurements returned by PageSpeed Insights, CrUX, and the recorded HTTP response.", results)
    if isinstance(results["direct_response_time_ms"], int):
        return ToolResult("speed", "Speed and field data", "succeeded",
                          "The scan measured the document response time. PageSpeed and CrUX data are unavailable without their optional API keys.", results)
    return ToolResult("speed", "Speed and field data", "unavailable",
                      "PageSpeed and CrUX keys are not configured and no document response time was recorded.", results)


async def _ai_access(ctx: PublicToolContext) -> ToolResult:
    bundle = await ctx.site_bundle()
    crawl_data = bundle["crawl"]
    result = crawl_data.get("ai_crawler_access") or ai_crawler_access.analyze(
        crawl_data.get("robots_text", ""), crawl_data["origin"], ["/"],
        policy_available=bool(crawl_data.get("robots_ok")))
    if not result.get("policy_available"):
        return ToolResult("ai_access", "AI crawler access", "unavailable",
                          "robots.txt could not be read, so declared crawler access is unknown.", result)
    return ToolResult("ai_access", "AI crawler access", "succeeded",
                      "Reported declared robots.txt rules only; access and citations were not independently verified.", result)


def _tokens(value: str) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", value.casefold()))


async def _content_gap(ctx: PublicToolContext) -> ToolResult:
    bundle = await ctx.site_bundle()
    on_site = _on_site_data(bundle)
    if not ctx.competitor_urls:
        if ctx.skip_competitors:
            return ToolResult("content_gap", "Content coverage", "succeeded",
                              "Competitor comparison was skipped; this result describes on-site heading coverage only.",
                              {"mode": "on_site_only", "on_site_coverage": on_site, "competitors": []})
        return ToolResult("content_gap", "Content coverage", "needs_input",
                          "Add 3 to 5 public competitor URLs to compare coverage, or skip to keep an on-site-only result.",
                          {"mode": "on_site_only", "on_site_coverage": on_site, "competitors": []})

    try:
        sources = content_gap.competitor_urls("\n".join(ctx.competitor_urls))
    except ValueError as error:
        return ToolResult("content_gap", "Content coverage", "needs_input", str(error),
                          {"mode": "on_site_only", "on_site_coverage": on_site, "competitors": []})
    fetcher = content_gap.robots_aware_fetcher()
    checked = []
    for source_url in sources:
        try:
            result = await crawl(source_url, max_pages=1, concurrency=1, delay=0.4, fetcher=fetcher,
                                 render="never", max_rendered=0, discover_maps=False)
        except PermissionError:
            checked.append({"url": source_url, "status": "not analyzed", "reason": "Public address or robots.txt policy blocked the fetch."})
            continue
        page = next((item for item in result.get("pages", {}).values()
                     if item.get("status") == 200 and item.get("title")), None)
        if not page:
            checked.append({"url": source_url, "status": "not analyzed", "reason": "No readable HTML page was recorded."})
            continue
        checked.append({"url": source_url, "status": "analyzed", "title": page["title"][:180],
                        "headings": [item["text"][:120] for item in page.get("headings", [])[:12]],
                        "observed_word_count": page.get("words", 0)})

    analyzed = [item for item in checked if item["status"] == "analyzed"]
    if not analyzed:
        return ToolResult("content_gap", "Content coverage", "unavailable",
                          "None of the supplied competitor pages could be analyzed under public-address and robots.txt rules.",
                          {"mode": "comparison_unavailable", "on_site_coverage": on_site, "competitors": checked})
    site_headings = [heading for page in bundle["crawl"].get("pages", {}).values() for heading in page.get("headings", [])]
    site_tokens = [_tokens(heading.get("text", "")) for heading in site_headings]
    candidate_topics = []
    for competitor in analyzed:
        for heading in competitor["headings"]:
            tokens = _tokens(heading)
            if tokens and not any(len(tokens & existing) / max(len(tokens | existing), 1) >= 0.5 for existing in site_tokens):
                candidate_topics.append(heading)
    unique_topics = list(dict.fromkeys(candidate_topics))[:25]
    return ToolResult("content_gap", "Content coverage", "succeeded",
                      f"Compared heading coverage on this site with {len(analyzed)} readable public competitor pages. No ranking or traffic data was inferred.",
                      {"mode": "competitor_structure_comparison", "on_site_coverage": on_site,
                       "competitors": checked, "candidate_topics_not_seen_on_site": unique_topics,
                       "method": "Heading-token overlap only; Search Console and JavaScript-rendered content were not supplied."})


async def _keyword_research(ctx: PublicToolContext) -> ToolResult:
    if not ctx.keyword_csv.strip():
        return ToolResult("keywords", "Imported keyword analysis", "needs_input",
                          "Import a Search Console query CSV to analyze recorded queries; no keyword volume is inferred.")
    if len(ctx.keyword_csv.encode("utf-8")) > 60_000:
        return ToolResult("keywords", "Imported keyword analysis", "needs_input", "Keyword CSV must be 60 KB or smaller.")
    try:
        rows = keywords.parse_csv(ctx.keyword_csv)
        result = keywords.analyse(rows)
    except ValueError as error:
        return ToolResult("keywords", "Imported keyword analysis", "needs_input", str(error))
    result["source"] = "visitor-supplied CSV; first-party data was not independently verified"
    return ToolResult("keywords", "Imported keyword analysis", "succeeded",
                      f"Analyzed {len(rows)} rows supplied in this scan. Metrics and estimates retain their CSV provenance.", result)


_COMMON_RESULT = _tool_schema({"summary": {"type": "object"}, "ranked_findings": {"type": "array"}})
REGISTRY: dict[str, ToolDefinition] = {
    "audit": ToolDefinition("audit", "Site audit", {"type": "object", "properties": {}}, _COMMON_RESULT, _audit),
    "speed": ToolDefinition("speed", "Speed and field data", {"type": "object", "properties": {}},
                             _tool_schema({"direct_response_time_ms": {"type": ["integer", "null"]}, "rendered_audit": {"type": "boolean"}}), _speed),
    "seo_files": ToolDefinition("seo_files", "SEO files and fixes", {"type": "object", "properties": {}},
                                 _tool_schema({"files": {"type": "array"}, "proposed_fixes": {"type": "array"}}), _seo_files),
    "content_gap": ToolDefinition("content_gap", "Content coverage", {"type": "object", "properties": {
        "competitor_urls": {"type": "array", "minItems": 0, "maxItems": 5, "items": {"type": "string", "format": "uri"}},
        "skip_competitors": {"type": "boolean"}}}, _tool_schema({"mode": {"type": "string"}, "candidate_topics_not_seen_on_site": {"type": "array"}}), _content_gap),
    "ai_access": ToolDefinition("ai_access", "AI crawler access", {"type": "object", "properties": {}},
                                 _tool_schema({"policy_source": {"type": "string"}, "policy_available": {"type": "boolean"}}), _ai_access),
    "keywords": ToolDefinition("keywords", "Imported keyword analysis", {"type": "object", "properties": {
        "csv": {"type": "string", "maxLength": 60_000}}}, _tool_schema({"queries": {"type": "integer"}, "opportunities": {"type": "array"}}), _keyword_research),
}

INTENT_TOOLS = {
    "Audit my site": ["audit", "speed", "seo_files", "ai_access"],
    "Check speed": ["speed"],
    "Fix my SEO files": ["seo_files"],
    "Find content gaps": ["content_gap"],
    "Check AI crawler access": ["ai_access"],
    "Import keywords": ["keywords"],
}


def route_tools(request_text: str, intent: str = "", selected: list[str] | None = None) -> list[str]:
    if selected:
        unknown = [tool_id for tool_id in selected if tool_id not in REGISTRY]
        if unknown or len(set(selected)) != len(selected):
            raise ValueError("Choose valid, unique tools for this scan.")
        return list(selected)
    if intent in INTENT_TOOLS:
        return list(INTENT_TOOLS[intent])
    text = request_text.casefold()
    rules = (
        ("keywords", ("keyword", "search console", "gsc csv", "query export")),
        ("ai_access", ("ai crawler", "gptbot", "claudebot", "perplexitybot", "robots access")),
        ("content_gap", ("content gap", "competitor", "topic coverage")),
        ("seo_files", ("sitemap", "robots.txt", "canonical", "llms.txt", "seo file")),
        ("speed", ("speed", "pagespeed", "page speed", "core web vitals", "lighthouse")),
    )
    for tool_id, phrases in rules:
        if any(phrase in text for phrase in phrases):
            return [tool_id]
    return list(INTENT_TOOLS["Audit my site"])


async def run_tools(tool_ids: list[str], context: PublicToolContext, progress: Progress) -> list[ToolResult]:
    async def run_one(tool_id: str) -> ToolResult:
        definition = REGISTRY[tool_id]
        await progress(tool_id, "running", f"Started {definition.name}.")
        try:
            result = await definition.run(context)
        except asyncio.CancelledError:
            raise
        except PermissionError:
            result = ToolResult(tool_id, definition.name, "failed", "A public-address or robots.txt policy check blocked a required fetch.")
        except TimeoutError:
            result = ToolResult(tool_id, definition.name, "failed", "The tool reached its time limit before a result was recorded.")
        except Exception as error:
            result = ToolResult(tool_id, definition.name, "failed", f"The tool could not complete ({type(error).__name__}).")
        await progress(tool_id, result.status, result.reason)
        return result

    return await asyncio.gather(*(run_one(tool_id) for tool_id in tool_ids))
