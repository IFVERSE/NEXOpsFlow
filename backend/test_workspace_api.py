import asyncio
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import workspace_api as api
from intelligence.nexops import worker
from intelligence.nexops.store import as_org
from hosted_worker import _runtime, _safe_error, _set_runtime, heartbeat_once


def test_worker_health_status_is_visible_and_redacts_connection_secrets():
    _runtime.clear()


def test_worker_heartbeat_uses_independent_connection(monkeypatch):
    calls = []
    class FakeDb:
        def __enter__(self): return self
        def __exit__(self, *_): pass
        def execute(self, query, params): calls.append((query, params))
    monkeypatch.setattr("hosted_worker.psycopg.connect", lambda url, autocommit: FakeDb())
    _runtime.clear()
    heartbeat_once("brief", "postgresql://local/test")
    assert calls and calls[0][1] == ("brief",)
    assert _runtime["brief"]["last_heartbeat_at"] is not None
    _runtime.clear()
    _set_runtime("intelligence", "degraded", error=_safe_error(
        RuntimeError("could not connect to postgresql://worker:secret-value@db.example/postgres")))
    response = api.health()
    worker = response["workers"]["intelligence"]
    assert response["status"] == "online"
    assert worker["state"] == "degraded"
    assert worker["last_error"]["kind"] == "RuntimeError"
    assert "secret-value" not in str(worker)
    assert "[redacted]" in worker["last_error"]["message"]
    _runtime.clear()


def test_workflow_boundaries(monkeypatch):
    space = uuid4()
    engine = api.Engine(":memory:")
    engine.llm.key = None
    monkeypatch.setattr(api, "engine", engine)
    client = TestClient(api.app)
    assert client.post("/workspace", json={"workspace": str(space), "action": "list"}).status_code == 401

    def call(action, uid="one", role="member", **kw):
        return api.dispatch(engine, api.Command(workspace=space, action=action, **kw), uid, role)

    with as_org(str(space)):
        args = dict(kind="content_brief", value="Local test topic", consent=True, submission=uuid4())
        rid = call("create", **args)["id"]
        assert call("create", **args)["id"] == rid
        assert asyncio.run(worker.run_one(engine, "test"))
        assert not call("list", uid="other")["runs"]
        with pytest.raises(HTTPException):
            call("view", uid="other", request=rid)
        view = call("view", request=rid)
        assert view["status"] == "needs_approval"
        approval = view["approvals"][0]
        assert api.digest(approval["subject"]) == approval["hash"]
        assert approval["next_steps"] == ["Write and publish"]
        choice = dict(request=rid, target=approval["id"], approval=True, digest=approval["hash"])
        with pytest.raises(HTTPException):
            call("decide", **choice)
        call("decide", uid="two", role="reviewer", **choice)
        assert asyncio.run(worker.run_one(engine, "test"))
        call("complete", request=rid, target="publish", value="Test evidence")
        assert asyncio.run(worker.run_one(engine, "test"))
        assert call("view", request=rid)["status"] == "completed"
        assert engine.store.verify_audit()
    with as_org(str(uuid4())):
        assert call("list", role="admin")["runs"] == []


def test_seo_audit_can_start_at_exact_page_on_verified_host():
    space = uuid4()
    engine = api.Engine(":memory:")
    asset = uuid4()
    alert_url = "https://www.examtice.com/exams/6a03134b46e9a202c00bd473"
    with as_org(str(space)):
        cmd = api.Command(workspace=space, action="create", kind="seo_audit", consent=True,
                          asset=asset, submission=uuid4(), target_url=alert_url,
                          value="Inspect the reported LCP page")
        created = api.dispatch(engine, cmd, "admin-user", "admin", "www.examtice.com")
        request = engine.store.get("request", created["id"])
        assert request["inputs"]["url"] == alert_url

        mismatched = cmd.model_copy(update={"submission": uuid4(), "target_url": "https://examtice.com/private"})
        with pytest.raises(HTTPException) as error:
            api.dispatch(engine, mismatched, "admin-user", "admin", "www.examtice.com")
        assert error.value.status_code == 422
