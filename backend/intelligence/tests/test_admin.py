from fastapi.testclient import TestClient
from nexops import admin, api
from nexops.engine import Engine
from nexops.store import as_org
from test_production import url  # noqa: F401  (runs on SQLite and, when configured, Postgres)

H = {"X-Admin": "1"}
BOSS, FIRST, SECOND = "boss@example.com", "seeded-password-123", "my-own-password-456"

def login(c, email, password):
    return c.post("/api/admin/login", json={"email": email, "password": password}, headers=H)

def change(c, email, old, new):
    assert login(c, email, old).status_code == 200
    assert c.get("/api/admin/overview").status_code == 403          # temporary password: nothing else works
    assert c.post("/api/admin/password", json={"current": old, "new": new}, headers=H).status_code == 200
    assert login(c, email, new).status_code == 200

def test_only_seeded_super_admin_can_grant(url, monkeypatch):
    monkeypatch.setenv("SUPERADMIN_EMAIL", BOSS)
    monkeypatch.setenv("SUPERADMIN_PASSWORD", FIRST)
    monkeypatch.setenv("NEXOPS_EMBEDDED_WORKER", "0")
    monkeypatch.setenv("NEXOPS_KEYS", "k1:root:admin:acme")
    e = Engine(url)
    app = api.create_app(e)
    with TestClient(app) as boss, TestClient(app) as ada:
        # a Studio admin key is NOT admin panel access
        for path in ("overview", "admins", "members", "audit", "requests"):
            assert boss.get(f"/api/admin/{path}", headers={"X-API-Key": "k1"}).status_code == 401
        assert boss.post("/api/admin/login", json={"email": BOSS, "password": FIRST}).status_code == 403   # no CSRF header
        change(boss, BOSS, FIRST, SECOND)
        granted = boss.post("/api/admin/admins", json={"email": "Ada@Example.com"}, headers=H).json()
        change(ada, "ada@example.com", granted["temporary_password"], "ada-private-password")
        assert ada.get("/api/admin/overview").status_code == 200
        assert ada.get("/api/admin/admins").status_code == 403
        assert ada.post("/api/admin/admins", json={"email": "eve@example.com"}, headers=H).status_code == 403
        assert ada.delete(f"/api/admin/admins/{BOSS}", headers=H).status_code == 403
        assert boss.delete(f"/api/admin/admins/{BOSS}", headers=H).status_code == 400    # super cannot be removed

        assert ada.post("/api/admin/members", json={"org": "acme", "user_id": "u1", "role": "approver"}, headers=H).status_code == 200
        assert ada.post("/api/admin/members", json={"org": "_platform", "user_id": "u1", "role": "admin"}, headers=H).status_code == 422
        assert e.store.memberships("u1") == {"acme": "approver"}
        assert ada.put("/api/admin/orgs/acme/settings", json={"weights": {"low": 2}}, headers=H).status_code == 200
        with as_org("acme"):
            rid = e.create("tidy the files", "u1")["id"]
        assert ada.get("/api/admin/requests").json()[0]["id"] == rid
        assert ada.post(f"/api/admin/orgs/acme/requests/{rid}/cancel", headers=H).status_code == 200
        assert ada.delete("/api/admin/orgs/acme/members/u1", headers=H).status_code == 200
        assert e.store.memberships("u1") == {}

        assert boss.delete("/api/admin/admins/ada@example.com", headers=H).status_code == 200
        assert ada.get("/api/admin/overview").status_code == 401                          # immediately
        assert login(ada, "ada@example.com", "ada-private-password").status_code == 401
        log = boss.get("/api/admin/audit").json()
        assert log["intact"] and {"admin.granted", "admin.revoked"} <= {x["type"] for x in log["events"]}

def test_seed_once_lockout_and_no_plaintext(url):
    a = admin.Admins(Engine(url).store)
    assert a.seed(BOSS, FIRST) and not a.seed("intruder@example.com", "another-password-999")
    assert [x["id"] for x in a.all()] == [BOSS] and FIRST not in str(a.all())
    for _ in range(5):
        try:
            a.login(BOSS, "wrong", "1.2.3.4")
        except Exception as err:
            assert err.status_code == 401
    try:
        a.login(BOSS, FIRST, "1.2.3.4")
        raise AssertionError("should be locked")
    except Exception as err:
        assert err.status_code == 429
    assert a.login(BOSS, FIRST, "5.6.7.8")[0]              # the lock is per source address
