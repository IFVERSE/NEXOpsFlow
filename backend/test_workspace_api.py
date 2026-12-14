import asyncio
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

import workspace_api as api
from intelligence.nexops import worker
from intelligence.nexops.store import as_org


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
