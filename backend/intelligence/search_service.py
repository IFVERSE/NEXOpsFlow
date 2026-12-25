"""Stateless Search Console analysis for the Next.js admin screen."""
import csv
import math
import os
from secrets import compare_digest

from fastapi import FastAPI, HTTPException, Request
from starlette.concurrency import run_in_threadpool

if __package__:
    from .nexops.seo import keywords
    from .nexops.seo.gsc_bundle import analyze_bundle
else:
    from nexops.seo import keywords
    from nexops.seo.gsc_bundle import analyze_bundle

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
MAX_BYTES = 512 * 1024


def report(raw: bytes):
    try:
        text = raw.decode("utf-8-sig")
        if "\x00" in text or len(text.splitlines()) > 5001:
            raise ValueError
        rows = keywords.parse_csv(text)
        if not rows:
            raise ValueError
        for row in rows:
            clicks, views, position = row["clicks"], row["impressions"], row["position"]
            if (not row["query"] or len(row["query"]) > 256
                    or not clicks.is_integer() or not views.is_integer()
                    or not 0 <= clicks <= views <= 10**12
                    or not math.isfinite(position) or position < 1):
                raise ValueError
    except (ValueError, TypeError, csv.Error):
        raise HTTPException(422, "Invalid Search Console export") from None
    return keywords.analyse(rows)


@app.post("/api/search-analysis")
@app.post("/v1/search-analysis")
async def analyse(request: Request):
    key = os.environ.get("NEXOPS_ANALYSIS_KEY", "")
    if len(key) < 32 or not key.isascii():
        raise HTTPException(503)
    if not compare_digest(request.headers.get("authorization", "").encode(), ("Bearer " + key).encode()):
        raise HTTPException(401)
    content_type = request.headers.get("content-type")
    if content_type not in ("text/csv", "application/zip"):
        raise HTTPException(415)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raise HTTPException(413)
        raw.extend(chunk)
    if content_type == "application/zip":
        try:
            return await run_in_threadpool(analyze_bundle, bytes(raw))
        except ValueError as error:
            raise HTTPException(422, str(error)) from None
    return await run_in_threadpool(report, bytes(raw))


@app.post("/api/search-analysis/bundle")
@app.post("/v1/search-analysis/bundle")
async def analyse_bundle_endpoint(request: Request):
    key = os.environ.get("NEXOPS_ANALYSIS_KEY", "")
    if len(key) < 32 or not key.isascii():
        raise HTTPException(503)
    if not compare_digest(request.headers.get("authorization", "").encode(), ("Bearer " + key).encode()):
        raise HTTPException(401)
    if request.headers.get("content-type") != "application/zip":
        raise HTTPException(415)
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > MAX_BYTES:
            raise HTTPException(413)
        raw.extend(chunk)
    try:
        return await run_in_threadpool(analyze_bundle, bytes(raw))
    except ValueError as error:
        raise HTTPException(422, str(error)) from None
