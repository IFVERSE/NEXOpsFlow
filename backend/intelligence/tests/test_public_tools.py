import asyncio

from nexops.seo import diagnostics
from nexops.seo.public_tools import PublicToolContext, route_tools, run_tools


def test_chips_and_text_route_to_distinct_tool_lists():
    assert route_tools("", "Audit my site") == ["audit", "speed", "seo_files", "ai_access"]
    assert route_tools("", "Check speed") == ["speed"]
    assert route_tools("", "Fix my SEO files") == ["seo_files"]
    assert route_tools("", "Find content gaps") == ["content_gap"]
    assert route_tools("please check GPTBot", "Custom request") == ["ai_access"]
    assert route_tools("import keyword CSV", "Custom request") == ["keywords"]


def test_router_rejects_unknown_and_duplicate_explicit_tools():
    for selected in (["audit", "audit"], ["made_up"]):
        try:
            route_tools("", selected=selected)
        except ValueError as error:
            assert "valid, unique" in str(error)
        else:
            raise AssertionError("Invalid tool selection was accepted")


def test_findings_mark_low_text_script_shell_as_unverified_without_rendering():
    crawl = {"origin": "https://example.org", "start": "https://example.org/", "sitemap_urls": [],
        "sitemap_ok": False, "robots_ok": True, "pages": {"https://example.org/": {
            "status": 200, "final": "https://example.org/", "title": "Example", "description": "",
            "h1": [], "canonical": "", "robots": "", "x_robots": "", "words": 12,
            "links": [], "scripted": True, "has_root_app": True, "images_missing_alt": 0,
            "bad_jsonld": 0, "schema": [], "viewport": "", "lang": "en", "ms": 120}}}
    finding = next(item for item in diagnostics.diagnose(crawl) if item["code"] == "js_shell")
    assert finding["verification"] == "unverified without rendering"


def test_progress_records_started_and_actual_tool_terminal_statuses():
    events = []

    async def progress(tool_id, status, reason):
        events.append((tool_id, status, reason))

    results = asyncio.run(run_tools(["keywords"], PublicToolContext("https://example.org/"), progress))
    assert results[0].status == "needs_input"
    assert [event[1] for event in events] == ["running", "needs_input"]
    assert all(event[2] for event in events)
