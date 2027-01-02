import asyncio
import time
from uuid import uuid4

import pytest
from pydantic import ValidationError
from fastapi import HTTPException
from starlette.responses import Response
from fastapi.testclient import TestClient
from starlette.requests import Request

import workspace_api as api
from intelligence.nexops import worker
from intelligence.nexops.store import as_org
from hosted_worker import (_runtime, _safe_error, _set_runtime, heartbeat_once,
                           initialize_workers, set_supervisor, supervisor_status)


def test_worker_health_status_is_visible_and_redacts_connection_secrets():
    _runtime.clear()
    _set_runtime("intelligence", "degraded", error=_safe_error(
        RuntimeError("could not connect to postgresql://worker:secret-value@db.example/postgres")))
    response = api.health()
    worker = response["workers"]["intelligence"]
    assert response["status"] == "online"
    assert worker["state"] == "degraded"
    assert worker["last_error"]["kind"] == "RuntimeError"
    assert worker["last_error"]["category"] == "connection_error"
    assert "secret-value" not in str(response)
    assert "db.example" not in str(response)
    assert not response["readiness"]["ready"]
    _runtime.clear()


def test_configured_workers_are_visible_before_database_connects(monkeypatch):
    _runtime.clear()
    monkeypatch.setenv("EXAMTICE_ORG_ID", "isolated-test-tenant")
    initialize_workers()
    assert {name: row["state"] for name, row in api.worker_status().items()} == {
        "brief": "starting", "intelligence": "starting", "seo": "starting"}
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
    assert "message" not in worker["last_error"]
    _runtime.clear()


def test_readiness_requires_registered_database_connected_workers(monkeypatch):
    _runtime.clear()
    monkeypatch.delenv("EXAMTICE_ORG_ID", raising=False)
    initialize_workers()
    set_supervisor("running")
    assert api.readiness_snapshot()["ready"] is False
    unavailable = Response()
    assert api.ready(unavailable)["ready"] is False
    assert unavailable.status_code == 503
    _set_runtime("intelligence", "connected")
    _set_runtime("intelligence", "idle")
    stale = api.readiness_snapshot()
    assert stale["ready"] is False
    assert stale["database"] == "connected"
    assert stale["heartbeats"] == "stale_or_missing"
    assert stale["errors"]["intelligence"]["category"] == "heartbeat_stale_or_missing"
    unavailable_without_heartbeat = Response()
    assert api.ready(unavailable_without_heartbeat)["ready"] is False
    assert unavailable_without_heartbeat.status_code == 503

    _set_runtime("intelligence", "idle", heartbeat=True)
    assert api.readiness_snapshot() == {
        "ready": True, "database": "connected", "heartbeats": "fresh",
        "workers": {"intelligence": "idle"}, "errors": {}}
    available = Response()
    assert api.ready(available)["ready"] is True
    assert available.status_code == 200

    _runtime["intelligence"]["last_heartbeat_at"] = time.time() - 121
    stale_heartbeat = Response()
    assert api.ready(stale_heartbeat)["ready"] is False
    assert stale_heartbeat.status_code == 503
    assert api.readiness_snapshot()["errors"]["intelligence"]["category"] == "heartbeat_stale_or_missing"
    _runtime.clear()
    set_supervisor("stopped")


def test_supervisor_task_failure_is_recorded_without_exception_text(monkeypatch):
    async def fail_main():
        raise RuntimeError("postgresql://user:secret-value@private.example/db")

    async def wait_for_shutdown():
        await asyncio.Event().wait()

    monkeypatch.setattr(api, "main", fail_main)
    monkeypatch.setattr(api, "serve_public_scans", wait_for_shutdown)
    _runtime.clear()
    async def exercise():
        async with api.lifespan(api.app):
            await asyncio.sleep(0)
            await asyncio.sleep(0)
            assert supervisor_status()["state"] == "failed"
    asyncio.run(exercise())
    assert "secret-value" not in str(api.health())
    assert api.health()["workers"]["intelligence"]["state"] == "failed"
    _runtime.clear()
    set_supervisor("not_started")


def test_public_copilot_quick_check_is_bounded_and_does_not_call_provider(monkeypatch):
    request = Request({"type": "http", "method": "POST", "path": "/copilot/public/chat",
                       "headers": [], "client": ("127.0.0.1", 1234), "server": ("test", 80),
                       "scheme": "http", "query_string": b"", "root_path": ""})
    monkeypatch.setattr(api.public_copilot_limiter, "allow", lambda _client: True)
    result = asyncio.run(api.public_copilot_chat(
        api.PublicCopilotMessage(message="Validate this JSON", quick_check="json", check_input='{"ok":true}'),
        request))
    assert result["provider"] == "deterministic"
    assert result["quick_check"]["valid"] is True


def test_public_copilot_rate_limit_returns_429(monkeypatch):
    request = Request({"type": "http", "method": "POST", "path": "/copilot/public/chat",
                       "headers": [], "client": ("127.0.0.1", 1234), "server": ("test", 80),
                       "scheme": "http", "query_string": b"", "root_path": ""})
    monkeypatch.setattr(api.public_copilot_limiter, "allow", lambda _client: False)
    with pytest.raises(HTTPException) as error:
        asyncio.run(api.public_copilot_chat(api.PublicCopilotMessage(message="Hi"), request))
    assert error.value.status_code == 429


def test_public_copilot_rejects_workspace_and_tool_fields():
    with pytest.raises(ValidationError):
        api.PublicCopilotMessage.model_validate({
            "message": "run my workflow", "workspace": str(uuid4()), "tool": "shell"})


def test_public_copilot_rejects_oversized_and_invalid_json_inputs():
    with pytest.raises(ValidationError):
        api.PublicCopilotMessage.model_validate({"message": "x", "quick_check": "json", "check_input": "x" * 12001})
    with pytest.raises(ValidationError):
        api.PublicCopilotMessage.model_validate({"message": "x", "quick_check": "shell"})


def test_public_copilot_invalid_json_and_url_return_safe_quick_check_results(monkeypatch):
    request = Request({"type": "http", "method": "POST", "path": "/copilot/public/chat",
                       "headers": [], "client": ("127.0.0.1", 1234), "server": ("test", 80),
                       "scheme": "http", "query_string": b"", "root_path": ""})
    monkeypatch.setattr(api.public_copilot_limiter, "allow", lambda _client: True)
    malformed = asyncio.run(api.public_copilot_chat(
        api.PublicCopilotMessage(message="Validate", quick_check="json", check_input="{"), request))
    invalid_url = asyncio.run(api.public_copilot_chat(
        api.PublicCopilotMessage(message="Check", quick_check="url", check_input="file:///etc/passwd"), request))
    assert malformed["quick_check"] == {"valid": False, "error": "Input is not valid for this check."}
    assert invalid_url["quick_check"]["valid"] is False


def test_public_copilot_timeout_returns_deterministic_fallback(monkeypatch):
    request = Request({"type": "http", "method": "POST", "path": "/copilot/public/chat",
                       "headers": [], "client": ("127.0.0.1", 1234), "server": ("test", 80),
                       "scheme": "http", "query_string": b"", "root_path": ""})
    async def timeout(_message):
        raise TimeoutError
    class TimedOut:
        async def answer(self, message):
            return await timeout(message)
    monkeypatch.setattr(api.public_copilot_limiter, "allow", lambda _client: True)
    monkeypatch.setattr(api, "PublicCopilot", TimedOut)
    result = asyncio.run(api.public_copilot_chat(api.PublicCopilotMessage(message="Explain"), request))
    assert result["provider"] == "deterministic"
    assert "NEXOpsFlow" in result["reply"]


def test_public_copilot_endpoint_is_anonymous_and_reaches_safe_check(monkeypatch):
    async def wait_for_shutdown():
        await asyncio.Event().wait()

    monkeypatch.setattr(api, "main", wait_for_shutdown)
    monkeypatch.setattr(api, "serve_public_scans", wait_for_shutdown)
    monkeypatch.setattr(api.public_copilot_limiter, "allow", lambda _client: True)
    with TestClient(api.app) as client:
        response = client.post("/copilot/public/chat", json={
            "message": "Validate JSON", "quick_check": "json", "check_input": "{\"ok\":true}"})
    assert response.status_code == 200
    assert response.json()["quick_check"]["valid"] is True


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
