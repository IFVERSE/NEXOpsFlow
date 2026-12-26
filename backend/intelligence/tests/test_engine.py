import asyncio, functools, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import pytest
from fastapi.testclient import TestClient
from nexops.api import create_app
from nexops.engine import Engine, classify
from nexops.orchestrator import NeedInput, validate_dag
from nexops.seo import crawler, diagnostics, keywords, net

WORDS = " ".join(["practice"] * 200)
def page(title, body, head=""):
    return f'<html lang="en"><head>{f"<title>{title}</title>" if title else ""}<meta name="viewport" content="width=device-width">{head}</head><body><h1>Exam practice</h1><p>{WORDS}</p>{body}</body></html>'

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

@pytest.fixture
def site(tmp_path, monkeypatch):
    monkeypatch.setenv("NEXOPS_ALLOW_PRIVATE", "1")
    root = tmp_path / "site"; root.mkdir()
    (root / "index.html").write_text(page("Exam practice for students", '<a href="/about.html">About</a><a href="/gone.html">x</a><a href="/secret.html">s</a>'))
    (root / "about.html").write_text(page("", ""))
    (root / "secret.html").write_text(page("Secret", ""))
    (root / "robots.txt").write_text("User-agent: *\nDisallow: /secret.html\n")
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(root)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield root, f"http://127.0.0.1:{srv.server_port}/"
    srv.shutdown()

async def no_speed(url):
    return {"available": False, "reason": "disabled in tests"}

def engine(tmp_path, **tools):
    return Engine(str(tmp_path / "t.db"), tools={"pagespeed": no_speed, **tools}, backoff=0)

def test_classify_and_dag():
    assert classify("Improve the technical SEO of our website")[0] == "seo_audit"
    assert classify("Reorganise the storeroom")[0] == "general"
    with pytest.raises(ValueError):
        validate_dag([{"key": "a", "deps": ["b"]}, {"key": "b", "deps": ["a"]}])

def test_ssrf_blocked(monkeypatch):
    monkeypatch.delenv("NEXOPS_ALLOW_PRIVATE", raising=False)
    for url in ("http://127.0.0.1/", "http://169.254.169.254/", "http://[::1]/", "file:///etc/passwd"):
        with pytest.raises(PermissionError):
            asyncio.run(net.fetch(url))

def test_crawl_diagnose_and_compare(site):
    _, url = site
    c = asyncio.run(crawler.crawl(url, delay=0))
    codes = {f["code"] for f in diagnostics.diagnose(c)}
    assert {"missing_title", "http_error", "no_sitemap", "missing_canonical"} <= codes
    assert any(u.endswith("secret.html") for u in c["disallowed"])
    before = [{"code": "missing_title", "urls": ["a", "b"]}]
    assert diagnostics.compare(before, [], {"a"})["unverified"] == [{"code": "missing_title", "url": "b"}]

def test_keywords():
    csv = "Query,Page,Clicks,Impressions,CTR,Position\njamb past questions,/a,5,1000,0.5%,6\njamb past question,/b,2,300,0.6%,8\njamb past questions,/b,1,500,0.2%,9\n"
    r = keywords.analyse(keywords.parse_csv(csv))
    assert r["opportunities"][0]["estimate_basis"] .startswith("mostly prior")
    assert r["cannibalisation"][0]["pages"] == ["/a", "/b"]
    assert r["clusters"]
    with pytest.raises(ValueError):
        keywords.parse_csv("a,b\n1,2\n")

def test_full_lifecycle(site, tmp_path):
    root, url = site
    e = engine(tmp_path)
    r = e.create(f"Improve the SEO of {url}", "nick", inputs={"url": url})
    rid = r["id"]
    run = lambda: asyncio.run(e.orch.run(rid))
    ask = lambda: next(q for q in e.store.list("question", rid) if q["answer"] is None)
    assert run() == "needs_input"
    assert ask()["key"] == "authorised"
    e.orch.answer(ask()["id"], "yes", "nick")
    assert run() == "needs_input"
    assert ask()["key"] == "gsc_csv"
    e.orch.answer(ask()["id"], "skip", "nick")
    assert run() == "needs_approval"
    a = e.store.list("approval", rid)[0]
    with pytest.raises(PermissionError):
        e.orch.decide(a["id"], True, "bob", "requester")
    e.orch.decide(a["id"], True, "lead", "approver", reviewed_hash=a["hash"])
    assert run() == "awaiting_implementation"
    with pytest.raises(ValueError):
        e.orch.complete_human(rid, "implement", "nick", " ")
    e.orch.complete_human(rid, "implement", "nick", "claimed done but nothing changed")
    assert run() == "needs_input"                     # verification refuses to trust the claim
    assert ask()["key"] == "verify_decision"
    for f in ("index.html", "about.html"):
        (root / f).write_text(page(f"Exam practice page {f}", '<a href="/about.html">About</a>',
            f'<link rel="canonical" href="{url}{"" if f=="index.html" else f}"><meta name="description" content="d {f}">'))
    (root / "sitemap.xml").write_text(f"<urlset><url><loc>{url}</loc></url><url><loc>{url}about.html</loc></url></urlset>")
    e.orch.answer(ask()["id"], "recheck", "nick")
    status = run()
    if status == "needs_input":                       # the removed /gone.html link is reported, not hidden
        e.orch.answer(ask()["id"], "accept-gap", "nick")
        status = run()
    assert status == "completed"
    assert any(d["kind"] == "report" for d in e.store.list("deliverable", rid))
    assert e.store.verify_audit()
    e.store.db.execute("UPDATE events SET actor='x' WHERE seq=1")
    assert not e.store.verify_audit()

def test_retry_block_and_tamper(tmp_path):
    calls = []
    async def flaky(url, **kw):
        calls.append(1)
        raise RuntimeError("network down")
    e = engine(tmp_path, crawl=flaky)
    r = e.create("monitor example.com", "nick", inputs={"url": "example.com", "authorised": "yes"})
    assert asyncio.run(e.orch.run(r["id"])) == "blocked"
    assert len(calls) == 3
    r = e.create("write a blog article", "nick", inputs={"topic": "how to revise"})
    asyncio.run(e.orch.run(r["id"]))
    a = e.store.list("approval", r["id"])[0]
    t = next(t for t in e.orch.tasks(r["id"]) if t["key"] == "brief")
    t["output"]["outline"] = "swapped after review"
    e.store.put("task", t)
    with pytest.raises(ValueError, match="changed"):
        e.orch.decide(a["id"], True, "lead", "approver", reviewed_hash=a["hash"])

def test_parallel_and_idempotent(tmp_path):
    e = engine(tmp_path)
    a = e.create("tidy files", "n", idempotency_key="k1")
    assert e.create("tidy files", "n", idempotency_key="k1")["id"] == a["id"]
    class Slow:
        name = "slow"
        async def run(self, ctx, task):
            await asyncio.sleep(0.3); return {}
    e.orch.agents["slow"] = Slow()
    r = {"id": "req_p", "request_id": "req_p", "status": "planned", "owner": "n", "inputs": {}, "text": "p"}
    e.store.put("request", r)
    e.orch.create_tasks("req_p", [{"key": k, "agent": "slow", "deps": [], "kind": "agent", "title": k} for k in "abc"])
    start = time.monotonic()
    assert asyncio.run(e.orch.run("req_p")) == "completed"
    assert time.monotonic() - start < 0.7

def test_api_roles(tmp_path, monkeypatch):
    # Keep this API-key test independent from the developer machine's hosted Auth settings.
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.setenv("NEXOPS_KEYS", "s1:ada:requester,s2:ben:requester")
    with TestClient(create_app(engine(tmp_path))) as c:
        assert c.get("/api/requests").status_code == 401
        rid = c.post("/api/requests", json={"text": "tidy the files"}, headers={"X-API-Key": "s1"}).json()["id"]
        assert c.get(f"/api/requests/{rid}", headers={"X-API-Key": "s2"}).status_code == 404
        assert c.get(f"/api/requests/{rid}", headers={"X-API-Key": "s1"}).status_code == 200
        assert c.post("/api/chat", json={"message": "status"}, headers={"X-API-Key": "s1"}).status_code == 400
