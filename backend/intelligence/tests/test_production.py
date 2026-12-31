import asyncio, functools, os, subprocess, sys, threading, time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import jwt, pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from nexops import api, calibration, worker
from nexops.auth import SupabaseVerifier
from nexops.engine import Engine
from nexops.seo import crawler, diagnostics
from nexops.seo.render import Renderer
from nexops.store import Store, as_org

PG_ADMIN = os.getenv("TEST_DATABASE_ADMIN_URL")
PG_APP = os.getenv("TEST_DATABASE_URL")             # a role that does NOT bypass row level security
needs_pg = pytest.mark.skipif(not (PG_ADMIN and PG_APP), reason="set TEST_DATABASE_URL and TEST_DATABASE_ADMIN_URL")

@pytest.fixture(params=["sqlite", pytest.param("postgres", marks=needs_pg)])
def url(request, tmp_path):
    if request.param == "sqlite":
        return str(tmp_path / "p.db")
    import psycopg
    with psycopg.connect(PG_ADMIN, autocommit=True) as c:
        if not c.info.dbname.endswith("_test") or os.getenv("NEXOPS_RESET_TEST_SCHEMA") != "1":
            pytest.fail("Use a disposable *_test database and explicitly enable NEXOPS_RESET_TEST_SCHEMA")
        c.execute("DROP SCHEMA IF EXISTS nexops CASCADE")
    Store.migrate(PG_ADMIN)
    return PG_APP

def test_organisations_are_isolated(url):
    e = Engine(url)
    with as_org("acme"):
        rid = e.create("tidy the files", "a")["id"]
    with as_org("globex"):
        assert e.store.get("request", rid) is None and e.store.list("task") == [] and e.store.events() == []
        e.create("tidy the files", "b", idempotency_key="k")
    for org in ("acme", "globex"):
        with as_org(org):
            assert len(e.store.list("request")) == 1 and e.store.verify_audit()

@needs_pg
def test_database_itself_enforces_isolation(url):
    if not url.startswith("postgres"):
        pytest.skip("postgres only")
    import psycopg
    e = Engine(url)
    with as_org("acme"):
        e.create("tidy the files", "a")
    with psycopg.connect(PG_APP) as c:                       # raw SQL, no app-level filter
        c.execute("SELECT set_config('nexops.org','globex',true)")
        assert c.execute("SELECT count(*) FROM nexops.docs").fetchone()[0] == 0
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            c.execute("DELETE FROM nexops.events")           # audit log is append-only

def test_jobs_run_once_and_dead_workers_are_replaced(url):
    a, b = Engine(url), Engine(url)
    with as_org("acme"):
        rid = a.create("tidy the files", "a")["id"]
        a.store.enqueue(rid)
    assert a.store.claim("w1", lease=0.3) == ("acme", rid)
    assert b.store.claim("w2") is None                       # held by someone else
    with as_org("acme"):
        task = a.orch.tasks(rid)[0]
        task["status"] = "running"
        a.store.put("task", task)                            # w1 "dies" mid-task
    time.sleep(0.4)
    assert asyncio.run(worker.run_one(b, "w2"))
    assert not a.store.heartbeat("acme", rid, "w1")          # the old worker is fenced off
    with as_org("acme"):
        assert b.view(rid)["request"]["status"] == "awaiting_implementation"
    assert b.store.claim("w3") is None

def test_targeted_worker_claims_only_the_selected_request_and_audits_lease(url):
    e = Engine(url)
    with as_org("acme"):
        target = e.create("tidy the selected files", "a")["id"]
        unrelated = e.create("tidy the unrelated files", "a")["id"]
        e.store.enqueue(target)
        e.store.enqueue(unrelated)

    assert asyncio.run(worker.run_one(
        e, "phase1-test-worker", org_id="acme", request_id=target
    ))

    with as_org("acme"):
        assert e.store.get_job("acme", target) is None
        untouched = e.store.get_job("acme", unrelated)
        assert untouched is not None and untouched["state"] == "queued"
        assert e.store.get("request", target)["status"] == "awaiting_implementation"
        events = e.store.events(target)
        claimed = next(event for event in events if event["type"] == "job.claimed")
        finished = next(event for event in events if event["type"] == "job.finished")
        assert claimed["data"]["worker"] == "phase1-test-worker"
        assert claimed["data"]["lease_until"] > claimed["ts"]
        assert finished["data"]["request_status"] == "awaiting_implementation"
        assert e.store.verify_audit()


@needs_pg
def test_many_worker_processes_share_the_queue(url):
    if not url.startswith("postgres"):
        pytest.skip("postgres only")
    e = Engine(url)
    with as_org("acme"):
        ids = [e.create(f"job number {i}", "a")["id"] for i in range(30)]
        for i in ids:
            e.store.enqueue(i)
    env = {**os.environ, "DATABASE_URL": url}
    procs = [subprocess.Popen([sys.executable, "-m", "nexops", "worker"], env=env, cwd=Path(__file__).parent.parent,
                              stdout=subprocess.DEVNULL, stderr=subprocess.PIPE) for _ in range(3)]
    try:
        with as_org("acme"):
            for _ in range(150):
                if all(r["status"] == "awaiting_implementation" for r in e.store.list("request")):
                    break
                time.sleep(0.2)
            assert {r["status"] for r in e.store.list("request")} == {"awaiting_implementation"}
            started = [(ev["request_id"], ev["data"]["task"]) for ev in e.store.events() if ev["type"] == "task.running"]
            assert len(started) == len(set(started)) == 30   # every task ran exactly once
            assert e.store.verify_audit()
    finally:
        for p in procs:
            p.terminate()
        errors = b"".join(p.communicate()[1] for p in procs)
    assert b"Traceback" not in errors, errors.decode()

def test_supabase_sign_in(tmp_path, monkeypatch):
    private, other = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
    class Keys:
        def get_signing_key_from_jwt(self, token):
            return type("K", (), {"key": private.public_key()})
    monkeypatch.setenv("SUPABASE_URL", "https://demo.supabase.co")
    monkeypatch.setenv("NEXOPS_EMBEDDED_WORKER", "0")
    monkeypatch.setattr(api, "SupabaseVerifier", lambda u, k: SupabaseVerifier(u, k, key_client=Keys()))
    e = Engine(str(tmp_path / "a.db"))
    e.store.add_member("acme", "ada", "requester")
    e.store.add_member("globex", "ben", "admin")
    def auth(sub, key=private, alg="ES256", **over):
        claims = {"sub": sub, "aud": "authenticated", "iss": "https://demo.supabase.co/auth/v1",
                  "exp": time.time() + 60, **over}
        return {"Authorization": "Bearer " + jwt.encode(claims, key, algorithm=alg)}
    with TestClient(api.create_app(e)) as c:
        assert c.get("/api/requests").status_code == 401
        assert c.get("/api/requests", headers=auth("ada", key=other)).status_code == 401
        assert c.get("/api/requests", headers=auth("ada", exp=time.time() - 5)).status_code == 401
        assert c.get("/api/requests", headers=auth("ada", iss="https://evil.example/auth/v1")).status_code == 401
        assert c.get("/api/requests", headers=auth("ada", key="x" * 40, alg="HS256")).status_code == 401
        assert c.get("/api/requests", headers=auth("stranger")).status_code == 403
        assert c.get("/api/requests", headers={**auth("ada"), "X-Org-Id": "globex"}).status_code == 403
        rid = c.post("/api/requests", json={"text": "tidy the files"}, headers=auth("ada")).json()["id"]
        assert c.get(f"/api/requests/{rid}", headers=auth("ada")).status_code == 200
        assert c.get(f"/api/requests/{rid}", headers=auth("ben")).status_code == 404   # other org, even as admin
        assert c.get("/api/requests", headers=auth("ben")).json() == []
        assert c.put("/api/settings", json={}, headers=auth("ada")).status_code == 403

SPA = """<html lang="en"><head><title>JavaScript exam app</title><meta name="viewport" content="width=device-width"></head>
<body><div id="root"></div><script src="/app.js"></script></body></html>"""
JS = """document.querySelector('#root').innerHTML='<h1>Practice exams</h1><a href="/deep.html">Deep</a><p>'+'word '.repeat(200)+'</p>';
fetch('http://127.0.0.2:9/steal').catch(()=>{}); fetch('/submit',{method:'POST'}).catch(()=>{});"""

def test_javascript_pages_are_rendered_safely(tmp_path, monkeypatch):
    monkeypatch.setenv("NEXOPS_ALLOW_PRIVATE", "1")
    for name, body in {"index.html": SPA, "app.js": JS, "deep.html": "<title>Deep page here</title>"}.items():
        (tmp_path / name).write_text(body)
    posts = []
    class H(SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_POST(self): posts.append(self.path); self.send_response(200); self.end_headers()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(tmp_path)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}/"
    static = asyncio.run(crawler.crawl(base, delay=0, render="never"))
    assert "js_shell" in {f["code"] for f in diagnostics.diagnose(static)} and len(static["pages"]) == 1
    full = asyncio.run(crawler.crawl(base, delay=0))
    page = full["pages"][base]
    assert page["rendered"] and page["words"] > 150 and base + "deep.html" in full["pages"]
    codes = {f["code"] for f in diagnostics.diagnose(full)}
    assert "js_dependent" in codes and "js_shell" not in codes and posts == []
    srv.shutdown()

def test_rendering_cannot_reach_private_addresses():
    hits, asked = [], []
    class H(SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self): hits.append(self.path); self.send_response(200); self.end_headers()
    srv = ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    secret = f"http://127.0.0.1:{srv.server_port}/secret"
    async def fetcher(url, **kw):
        from nexops.seo.net import Page, fetch
        asked.append(url)
        if url == "http://public.test/":
            html = f"<img src='{secret}'><script src='{secret}.js'></script><script>fetch('{secret}')</script>"
            return Page(url, 200, headers={"content-type": "text/html"}, body=html.encode())
        return await fetch(url, **kw)                # the real guard
    async def go():
        r = Renderer(fetcher)
        try:
            await r.render("http://public.test/")
        finally:
            await r.close()
    asyncio.run(go())
    srv.shutdown()
    assert secret in asked and hits == []            # the browser asked; nothing got through

def test_calibration_learns_from_your_data():
    rows = [{"query": f"q{p}", "page": "", "clicks": p * 300, "impressions": 10000, "position": p} for p in range(1, 11)]
    curve = calibration.fit_curve(rows)["ctr"]       # deliberately upside-down data
    assert all(curve[p] >= curve[p + 1] - 1e-9 for p in range(1, 10))
    high = calibration.fit_curve([{"query": "a", "clicks": 3000, "impressions": 10000, "position": 5}])["ctr"][5]
    assert 0.2 < high <= 0.3                          # moved from the 5% prior towards your 30%
    pages = [f"https://x.com/p{i}" for i in range(12)]
    snap = lambda end, clicks: {"site": "x.com", "period_end": end,
                                "rows": [{"page": p, "clicks": clicks(i)} for i, p in enumerate(pages)]}
    snaps = [snap("2026-01-31", lambda i: 100), snap("2026-03-31", lambda i: 200 if i < 6 else 100)]
    fixes = [{"code": "missing_title", "urls": pages[:6], "date": "2026-02-15"}]
    out = calibration.impact_multipliers(snaps, fixes)["missing_title"]
    assert out["used"] and 1.0 < out["multiplier"] <= 1.5
    few = calibration.impact_multipliers(snaps, [{**fixes[0], "urls": pages[:2]}])["missing_title"]
    assert not few["used"] and few["multiplier"] == 1.0
