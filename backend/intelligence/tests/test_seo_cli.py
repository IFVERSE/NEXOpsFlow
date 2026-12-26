import asyncio
import json
from pathlib import Path

import pytest
from click.testing import CliRunner

from nexops.seo_cli import adapter, cli
from nexops.seo.net import Page

URL = "https://www.example.com"
CONFIG = """project:
  name: fixture
  production_url: https://www.example.com
  allowed_domains: [www.example.com, test.example.com]
"""


@pytest.fixture
def invoke(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    monkeypatch.delenv("NEXOPS_ALLOW_PRIVATE", raising=False)
    monkeypatch.delenv("NEXOPS_PROXY", raising=False)
    Path("nexops-seo.yaml").write_text(CONFIG)
    def call(*args):
        return CliRunner().invoke(cli.root, list(args))
    return call


def site(monkeypatch, html="<title>A valid test heading</title>", status=200):
    calls = []
    async def fake(url, validate_url=None):
        if validate_url is not None:
            await validate_url(url)
        calls.append(url)
        if url.endswith("/robots.txt"):
            return Page(url, 200, "User-agent: *\nDisallow: /private\n")
        if url.endswith("/sitemap.xml"):
            return Page(url, 200, "<urlset><url><loc>"+URL+"/</loc></url></urlset>")
        return Page(url, status, html, {"content-type": "text/html"})
    monkeypatch.setattr(adapter.net, "fetch", fake)
    return calls


def test_configuration(invoke, monkeypatch):
    assert invoke("--help").exit_code == invoke("version").exit_code == 0
    assert invoke("config", "validate", "--target", "https://127.0.0.1").exit_code == 2
    for value in ["https://www.example.com.evil.net", "http://www.example.com",
                  "https://token@www.example.com", "https://www.example.com:8443"]:
        assert invoke("config", "validate", "--target", value).exit_code == 2
    for invalid in ["seo: {max_pages: '2'}", "unknown: true", "ci: {}\nci: {}"]:
        Path("nexops-seo.yaml").write_text(CONFIG + invalid)
        assert invoke("config", "validate").exit_code == 2
    Path("nexops-seo.yaml").write_text(CONFIG.replace(URL, "$"+"{SITE_URL}"))
    monkeypatch.delenv("SITE_URL", raising=False)
    assert invoke("config", "validate").exit_code == 2
    monkeypatch.setenv("SITE_URL", URL)
    assert invoke("doctor", "--format", "json").exit_code == 0
    assert invoke("validate", "metadata", "--routes", "//bad.com").exit_code == 2


@pytest.mark.parametrize("exc,code", [(RuntimeError, 3), (PermissionError, 4),
                                      (ConnectionError, 5), (TimeoutError, 6)])
def test_errors(invoke, monkeypatch, exc, code):
    async def fail(*args, **kwargs):
        raise exc("secret-value")
    monkeypatch.setattr(adapter.net, "fetch", fail)
    r = invoke("audit", "run", "--format", "json")
    assert r.exit_code == code and "secret-value" not in r.output
    assert json.loads(r.output)["complete"] is False


def test_gate_and_artifacts(invoke, monkeypatch):
    calls = site(monkeypatch)
    args = ["validate", "metadata", "--routes", "/?token=secret-value", "--output", "out"]
    r = invoke(*args, "--format", "html", "--quiet")
    assert r.exit_code == 1 and not r.output
    raw = Path("out/report.json").read_text()
    assert "secret-value" not in raw and json.loads(raw)["exceeded"] == ["missing_descriptions"]
    assert Path("out/report.html").is_file()
    assert invoke("audit", "report", "--input", "out/report.json").exit_code == 1
    assert calls.count(URL + "/?token=secret-value") == 1


def test_baseline(invoke, monkeypatch):
    site(monkeypatch)
    args = ["check", "indexability", "--routes", "/"]
    assert invoke(*args, "--output", "before").exit_code == 0
    site(monkeypatch, '<meta name="robots" content="noindex">')
    baseline = Path("before/report.json")
    saved = baseline.read_bytes()
    assert invoke(*args, "--baseline", str(baseline), "--output", "before").exit_code == 2
    assert baseline.read_bytes() == saved
    result = invoke(*args, "--output", "after", "--baseline", str(baseline), "--format", "json")
    assert result.exit_code == 1
    assert json.loads(result.output)["diff"]["new"][0]["code"] == "noindex"
    assert invoke("audit", "compare", "--input", "after/report.json", "--baseline", str(baseline)).exit_code == 1


def test_limits_and_permissions(invoke, monkeypatch):
    site(monkeypatch, '<a href="/next">Next</a>')
    Path("nexops-seo.yaml").write_text(CONFIG + "seo: {max_pages: 1}")
    assert invoke("check", "links").exit_code == 6
    assert invoke("validate", "robots", "--routes", "/private").exit_code == 1
    site(monkeypatch, status=403)
    assert invoke("audit", "run").exit_code == 4
    monkeypatch.setenv("NEXOPS_ALLOW_PRIVATE", "1")
    assert invoke("audit", "run").exit_code == 2


def test_timeout(invoke, monkeypatch):
    async def slow(*args, **kwargs):
        await asyncio.sleep(5)
    monkeypatch.setattr(adapter.net, "fetch", slow)
    assert invoke("ci", "run", "--timeout", "0.02").exit_code == 6


def test_redirect_guard(invoke, monkeypatch):
    async def redirected(url, validate_url):
        await validate_url("https://outside.example.net/")
    monkeypatch.setattr(adapter.net, "fetch", redirected)
    assert invoke("validate", "robots").exit_code == 4


def test_performance_incomplete(invoke, monkeypatch):
    async def partial(url):
        return {"available": True, "field": {"lcp_ms": 1000}}
    monkeypatch.setattr(adapter.pagespeed, "pagespeed", partial)
    assert invoke("check", "performance").exit_code == 6


def test_staging_and_cache(invoke, monkeypatch):
    calls = site(monkeypatch)
    args = ["--target", "staging", "--staging-target", "https://test.example.com", "validate", "robots"]
    assert invoke(*args).exit_code == 0
    assert calls.count("https://test.example.com/") == 1
    calls.clear()
    assert invoke(*args, "--no-cache").exit_code == 0
    assert calls.count("https://test.example.com/") == 2


def test_sitemap_and_link_checks(invoke, monkeypatch):
    site(monkeypatch)
    assert invoke("validate", "sitemap").exit_code == 0
    original = adapter.net.fetch
    async def invalid(url, validate_url):
        if url.endswith(".xml"):
            return Page(url, 200, "<urlset><loc>" + URL + "/</loc>")
        return await original(url, validate_url)
    monkeypatch.setattr(adapter.net, "fetch", invalid)
    assert invoke("validate", "sitemap").exit_code == 1
    calls = site(monkeypatch, '<a href="/linked">Follow</a>')
    assert invoke("check", "links", "--routes", "/").exit_code == 0
    assert URL + "/linked" in calls


def test_schema_and_timeout_arguments(invoke, monkeypatch):
    site(monkeypatch, '<script type="application/ld+json">invalid</script>')
    assert invoke("validate", "structured-data", "--fail-on", "medium").exit_code == 1
    assert invoke("audit", "run", "--timeout", "nan").exit_code == 2
    assert invoke("audit", "run", "--fail-on", "typo").exit_code == 2
