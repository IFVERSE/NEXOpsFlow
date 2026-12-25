import hashlib
import hmac
import time
import asyncio

import pytest
from fastapi import HTTPException
from starlette.requests import Request

from public_scans import _client_ip, _issue_pow_challenge, _positive_limit, _scan_token, _verify_pow, scan_challenge


def _solve(challenge: str) -> int:
    nonce = 0
    while True:
        digest = hashlib.sha256(f"{challenge}:{nonce}".encode()).digest()
        if digest[0] == 0 and digest[1] == 0:
            return nonce
        nonce += 1


def test_signed_proof_is_bound_to_the_issuing_ip(monkeypatch):
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", "test-only-analysis-key-with-32-bytes-minimum")
    challenge = _issue_pow_challenge("203.0.113.10")
    _verify_pow(challenge, _solve(challenge), "203.0.113.10")
    with pytest.raises(HTTPException) as error:
        _verify_pow(challenge, _solve(challenge), "203.0.113.11")
    assert error.value.status_code == 403


def test_incomplete_or_modified_proof_is_rejected(monkeypatch):
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", "test-only-analysis-key-with-32-bytes-minimum")
    challenge = _issue_pow_challenge("203.0.113.10")
    with pytest.raises(HTTPException) as error:
        _verify_pow(challenge, 0, "203.0.113.10")
    assert error.value.status_code == 403
    with pytest.raises(HTTPException) as error:
        _verify_pow(challenge + "x", _solve(challenge), "203.0.113.10")
    assert error.value.status_code == 403


def _request(headers=None, client=("10.0.0.4", 4321)):
    return Request({
        "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET",
        "scheme": "http", "path": "/", "raw_path": b"/", "query_string": b"", "root_path": "",
        "headers": [(name.lower().encode(), value.encode()) for name, value in (headers or {}).items()],
        "client": client, "server": ("worker", 8080),
    })


def test_signed_vercel_ip_is_used_only_with_shared_secret(monkeypatch):
    secret = "test-shared-secret-with-at-least-32-bytes"
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", secret)
    timestamp = str(int(time.time()))
    ip = "8.8.4.4"
    signature = hmac.new(secret.encode(), f"{timestamp}\n{ip}".encode(), hashlib.sha256).hexdigest()
    request = _request({
        "x-nexops-client-ip": ip,
        "x-nexops-client-ip-timestamp": timestamp,
        "x-nexops-client-ip-signature": signature,
        "x-forwarded-for": "8.8.4.4, 10.0.0.9",
    })
    assert _client_ip(request) == ip

    monkeypatch.delenv("NEXOPS_ANALYSIS_KEY")
    assert _client_ip(request) == "10.0.0.4"


def test_unsigned_or_stale_ip_headers_fall_back_to_connection_peer(monkeypatch):
    secret = "test-shared-secret-with-at-least-32-bytes"
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", secret)
    timestamp = str(int(time.time()) - 120)
    ip = "8.8.4.4"
    signature = hmac.new(secret.encode(), f"{timestamp}\n{ip}".encode(), hashlib.sha256).hexdigest()
    request = _request({
        "x-nexops-client-ip": ip,
        "x-nexops-client-ip-timestamp": timestamp,
        "x-nexops-client-ip-signature": signature,
        "x-forwarded-for": "198.51.100.10",
    })
    assert _client_ip(request) == "10.0.0.4"


def test_challenge_is_off_by_default(monkeypatch):
    monkeypatch.delenv("PUBLIC_SCAN_CHALLENGE", raising=False)
    monkeypatch.delenv("NEXOPS_TURNSTILE_SECRET_KEY", raising=False)
    assert asyncio.run(scan_challenge(_request())) == {"mode": "off"}


def test_scan_token_is_stable_for_same_visitor_and_request(monkeypatch):
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", "test-shared-secret-with-at-least-32-bytes")
    first = _scan_token("visitor-hash", "be406f29-8bc2-4cbb-921a-2a2f4615c1f8")
    assert _scan_token("visitor-hash", "be406f29-8bc2-4cbb-921a-2a2f4615c1f8") == first
    assert _scan_token("other-visitor-hash", "be406f29-8bc2-4cbb-921a-2a2f4615c1f8") != first


@pytest.mark.parametrize(("value", "expected"), [("9", 9), ("0", 3), ("nope", 3), ("100001", 3)])
def test_public_scan_limits_are_bounded_and_configurable(monkeypatch, value, expected):
    monkeypatch.setenv("PUBLIC_SCAN_PER_IP_HOURLY_LIMIT", value)
    assert _positive_limit("PUBLIC_SCAN_PER_IP_HOURLY_LIMIT", 3) == expected
