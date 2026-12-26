import hashlib

import pytest
from fastapi import HTTPException

from public_scans import _issue_pow_challenge, _public_scan_token, _verify_pow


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


def test_public_scan_retry_token_is_stable_and_bound_to_ip_and_request(monkeypatch):
    monkeypatch.setenv("NEXOPS_ANALYSIS_KEY", "test-only-analysis-key-with-32-bytes-minimum")
    token = _public_scan_token("random-request-id-that-is-long-enough", "203.0.113.10")
    assert token == _public_scan_token("random-request-id-that-is-long-enough", "203.0.113.10")
    assert token != _public_scan_token("another-request-id-that-is-long-enough", "203.0.113.10")
    assert token != _public_scan_token("random-request-id-that-is-long-enough", "203.0.113.11")
