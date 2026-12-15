import pytest

from nexops.seo.ai_crawler_access import analyze


def test_reports_declared_agent_specific_robots_rules():
    robots = """User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /private

User-agent: Google-Extended
Disallow: /
"""
    result = analyze(robots, "https://example.com", ["/", "/private/report"])
    by_agent = {item["agent"]: item for item in result["crawlers"]}

    assert by_agent["GPTBot"]["paths"] == [
        {"path": "/", "allowed": True},
        {"path": "/private/report", "allowed": False},
    ]
    assert by_agent["Google-Extended"]["paths"][0]["allowed"] is False
    assert by_agent["ClaudeBot"]["paths"][1]["allowed"] is True
    assert "does not verify" in result["limitations"]


def test_unavailable_robots_policy_is_unknown_not_open():
    result = analyze("", "https://example.com", ["/"], policy_available=False)
    assert result["policy_available"] is False
    assert all(item["paths"][0]["allowed"] is None for item in result["crawlers"])


@pytest.mark.parametrize("origin", [
    "ftp://example.com", "https://user@example.com", "https://example.com/path",
])
def test_requires_clean_http_or_https_origin(origin):
    with pytest.raises(ValueError):
        analyze("", origin)


def test_rejects_foreign_paths_and_oversized_path_sets():
    with pytest.raises(ValueError):
        analyze("", "https://example.com", ["https://other.example/path"])
    with pytest.raises(ValueError):
        analyze("", "https://example.com", [f"/p{i}" for i in range(51)])
