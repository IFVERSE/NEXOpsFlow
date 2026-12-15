from __future__ import annotations

import os
import ipaddress
from datetime import datetime, timezone
from urllib.parse import urlsplit

import httpx
from pydantic import BaseModel, Field, field_validator


class CruxInput(BaseModel):
    url: str = Field(min_length=8, max_length=2048)
    form_factor: str | None = None

    @field_validator("url")
    @classmethod
    def public_https_url(cls, value: str) -> str:
        parsed = urlsplit(value)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            raise ValueError("use a public HTTPS URL without embedded credentials")
        if parsed.hostname.lower() in {"localhost", "localhost.localdomain"} or parsed.hostname.lower().endswith((".local", ".internal")):
            raise ValueError("private or local URLs are not supported")
        try:
            if not ipaddress.ip_address(parsed.hostname).is_global:
                raise ValueError("private or local URLs are not supported")
        except ValueError as error:
            if str(error) == "private or local URLs are not supported":
                raise
        return value

    @field_validator("form_factor")
    @classmethod
    def valid_form_factor(cls, value):
        if value not in (None, "PHONE", "DESKTOP", "TABLET"):
            raise ValueError("form_factor must be PHONE, DESKTOP, or TABLET")
        return value


class CruxOutput(BaseModel):
    provider: str = "Chrome UX Report API"
    observed_at: str
    query_config: dict
    record_returned: bool
    eligibility: str = "unknown"
    metrics: dict = Field(default_factory=dict)
    limitation: str = "Field data represents eligible Chrome user experiences and may not be available for every URL or origin; no record does not establish ineligibility."


async def query_crux(url: str, form_factor: str | None = None) -> dict:
    key = os.getenv("CRUX_API_KEY")
    if not key:
        raise RuntimeError("CrUX API is not configured")
    body: dict = {"url": url}
    if form_factor:
        body["formFactor"] = form_factor
    async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
        response = await client.post("https://chromeuxreport.googleapis.com/v1/records:queryRecord",
                                     params={"key": key}, json=body)
    observed_at = datetime.now(timezone.utc).isoformat()
    config = {"url": url, "form_factor": form_factor, "aggregation": "CrUX API response"}
    if response.status_code == 404:
        return CruxOutput(observed_at=observed_at, query_config=config, record_returned=False).model_dump()
    response.raise_for_status()
    data = response.json().get("record", {})
    metrics = {name: metric for name, metric in data.get("metrics", {}).items()}
    return CruxOutput(observed_at=observed_at, query_config=config, record_returned=bool(data),
                      eligibility="record_returned" if data else "unknown", metrics=metrics).model_dump()
