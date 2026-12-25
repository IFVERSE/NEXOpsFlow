import json
from pathlib import Path
from xml.etree import ElementTree

import pytest

from nexops.seo.public_scan import analyze_crawl, normalize_target


def test_public_scan_and_agent_panel_sources_are_utf8_without_mojibake():
    repository = Path(__file__).resolve().parents[3]
    markers = ("Â", "â†", "âœ")
    for relative in ("components/landing/public-scan.tsx", "app/(platform)/workspace/agent-panel.tsx"):
        source = (repository / relative).read_text(encoding="utf-8")
        assert not any(marker in source for marker in markers), f"Mojibake found in {relative}"


@pytest.mark.parametrize("url", ["http://127.0.0.1/", "http://10.0.0.1/", "http://[::1]/", "http://localhost/",
                                  "http://metadata.google.internal/", "https://example.com:8443/"])
def test_public_scan_rejects_private_or_nonstandard_targets(url):
    with pytest.raises(ValueError):
        normalize_target(url)


def test_public_scan_builds_valid_recommendation_files_without_page_text():
    summary, files = analyze_crawl({"origin": "https://example.org", "robots_ok": True, "sitemap_ok": False,
        "robots_text": "User-agent: *\nDisallow: /private/\n", "pages": {
            "https://example.org/": {"status": 200, "ms": 220, "title": "Home", "description": "", "h1": ["Home"],
                                     "canonical": "", "schema": ["WebSite"], "bad_jsonld": 0, "links": [], "text": "secret"},
            "https://example.org/old": {"status": 404, "ms": 80, "links": []},
        }})
    assert summary["pages_scanned"] == 2
    assert "Page returned HTTP 404" in [finding["title"] for finding in summary["findings"]]
    assert "description" not in files["sitemap.xml"][1]
    ElementTree.fromstring(files["sitemap.xml"][1])
    json.loads(files["metadata.json"][1])
    json.loads(files["structured-data.jsonld"][1])
    assert "Disallow: /private/" in files["robots.txt"][1]
    assert "secret" not in json.dumps(summary)
    assert "canonical-tags.html" in files


def test_examtice_alias_and_dev_exports_use_www_canonical_and_sitemap():
    summary, files = analyze_crawl({"origin": "https://dev.examtice.com", "robots_ok": True, "sitemap_ok": True,
        "sitemap_urls": ["https://dev.examtice.com/", "https://www.examtice.com/exams", "https://other.example/out"],
        "pages": {"https://dev.examtice.com/": {"status": 200, "ms": 120, "title": "Examtice", "h1": ["Examtice"],
            "canonical": "", "links": [], "schema": [], "bad_jsonld": 0}}})
    assert summary["default_product_host_status"] == "non-production"
    assert "https://www.examtice.com/" in files["sitemap.xml"][1]
    assert "https://www.examtice.com/" in files["canonical-tags.html"][1]
    assert "dev.examtice.com" not in files["canonical-tags.html"][1]
    metadata = json.loads(files["metadata.json"][1])
    assert metadata["canonical_root"] == "https://www.examtice.com/"
    assert metadata["sitemap_scope"] == "source sitemap URLs"
    assert "other.example" not in files["sitemap.xml"][1]
