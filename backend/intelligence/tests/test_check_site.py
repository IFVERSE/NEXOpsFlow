import pytest
from nexops.seo.check_site import extract_url, report

def test_extracts_url_from_github_issue_markdown():
    assert extract_url("### Website\n\nhttps://www.examtice.com/") == "https://www.examtice.com/"

def test_rejects_issue_body_without_public_url():
    with pytest.raises(ValueError):
        extract_url("Please check my website")

def test_orders_by_severity_and_sanitizes_mentions():
    finding = lambda s, t: {"severity": s, "title": t, "evidence": "@someone", "fix": "Fix it."}
    text = report({"origin": "https://a.com", "pages_scanned": 1, "pages": [{"status": 200}],
                   "findings": [finding("low", "Minor"), finding("critical", "Serious")]})
    assert text.index("Serious") < text.index("Minor") and "@someone" not in text

def test_unreachable_site_is_not_reported_as_healthy():
    text = report({"origin": "https://a.com", "pages_scanned": 0, "pages": [], "findings": []})
    assert "could not be assessed" in text
