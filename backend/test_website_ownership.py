import asyncio
from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest

import website_ownership as ownership
import workspace_api as api


@pytest.mark.parametrize("value,addresses,valid", [
    ("exact", ["93.184.216.34"], True),
    ("missing", ["93.184.216.34"], False),
    ("prefix", ["93.184.216.34"], False),
    ("exact", ["93.184.216.34", "::1"], False),
    ("exact", ["10.1.0.4"], False),
    ("exact", [], False),
])
def test_txt(monkeypatch, value, addresses, valid):
    nonce = uuid4()
    async def resolve(name, kind, **kwargs):
        if kind == "TXT":
            assert name == "_nexopsflow.shop.example.com."
            expected = str(nonce) if value == "exact" else str(nonce) + "-wrong"
            return [] if value == "missing" else [SimpleNamespace(strings=[b"nexopsflow-", b"verification=" + expected.encode()])]
        assert name == "shop.example.com."
        return [SimpleNamespace(address=ip) for ip in addresses if (":" in ip) == (kind == "AAAA")]
    monkeypatch.setattr(ownership.dns.asyncresolver, "resolve", resolve)
    assert asyncio.run(ownership.prove("shop.example.com", nonce)) is valid


def test_verification_access_and_proof(monkeypatch):
    client = TestClient(api.app)
    data = {"workspace": str(uuid4()), "asset": str(uuid4())}
    assert client.post("/websites/verify", json=data).status_code == 401
    assert client.post("/websites/verify", json=dict(data, domain="example.com")).status_code == 422
    role = "member"
    uid = str(uuid4())
    nonce = str(uuid4())
    calls = []
    async def membership(token, space):
        assert str(space) == data["workspace"]
        return uid, role
    class Service:
        async def __aenter__(self):
            return self
        async def __aexit__(self, *args):
            pass
        async def post(self, path, json):
            assert path.endswith("verify_website_step")
            calls.append(dict(json))
            return SimpleNamespace(status_code=200, json=lambda: [{"hostname":"shop.example.com","nonce":nonce}])
    async def prove(host, challenge):
        assert (host, challenge) == ("shop.example.com", nonce)
        return valid
    monkeypatch.setattr(api, "membership", membership)
    monkeypatch.setattr(ownership, "service", Service)
    monkeypatch.setattr(ownership, "prove", prove)
    assert client.post("/websites/verify", json=data).status_code == 403
    assert not calls
    role = "admin"
    valid = False
    assert client.post("/websites/verify", json=data).status_code == 422
    assert len(calls) == 1 and "proof" not in calls[0]
    valid = True
    assert client.post("/websites/verify", json=data).json() == {"verified": True}
    assert calls[-1] == {"space":data["workspace"],"asset":data["asset"],"actor":uid,"proof":nonce}


def test_scan_requires_ownership(monkeypatch):
    async def membership(*args):
        return str(uuid4()), "admin"
    monkeypatch.setattr(api, "membership", membership)
    client = TestClient(api.app)
    response = client.post("/workspace", json={"workspace":str(uuid4()),"kind":"seo_audit",
        "action":"create","consent":True,"value":"Review site","submission":str(uuid4())})
    assert response.status_code == 403
