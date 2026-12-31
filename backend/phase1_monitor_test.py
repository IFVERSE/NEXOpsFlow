"""Run one guarded Phase 1 monitor through the authenticated workspace API.

The runner creates the request through Render's POST /workspace endpoint, then
lets the normal Render worker claim it or claims only that exact request with the
same worker implementation from this checkout. It never drains the global queue.
"""
from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from datetime import datetime, timezone
from urllib.parse import urlsplit
from uuid import UUID, uuid4

import httpx

from hosted_worker import database_url
from website_ownership import owned_crawl
from intelligence.nexops import worker
from intelligence.nexops.engine import Engine
from intelligence.nexops.store import as_org


EXPECTED_TASKS = {"intake", "crawl", "diagnose", "report"}
TERMINAL_FAILURES = {"blocked", "needs_input", "needs_approval", "awaiting_implementation", "cancelled"}


def required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment setting: {name}")
    return value


def workspace_endpoint(base: str) -> str:
    parsed = urlsplit(base)
    if (parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password
            or parsed.query or parsed.fragment):
        raise RuntimeError("PHASE1_API_URL must be an HTTPS API base URL without credentials, query, or fragment")
    return base.rstrip("/") if parsed.path.rstrip("/").endswith("/workspace") else base.rstrip("/") + "/workspace"


def submit_request(api_url: str, token: str, workspace: str, asset: str) -> tuple[str, str]:
    submission = uuid4()
    marker = f"PHASE1-MONITOR-{datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')}-{submission.hex[:10]}"
    body = {
        "workspace": workspace,
        "action": "create",
        "kind": "monitor",
        "value": (
            f"{marker}: controlled, read-only monitoring check of this workspace's verified website. "
            "Inspect exactly one page. Do not modify, publish, or submit any website changes."
        ),
        "submission": str(submission),
        "consent": True,
        "asset": asset,
        "max_pages": 1,
    }
    with httpx.Client(timeout=30, trust_env=False) as client:
        response = client.post(
            api_url,
            json=body,
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        )
    if response.status_code not in (200, 201):
        detail = " ".join(response.text.split())[:600]
        raise RuntimeError(f"Workspace request creation failed (HTTP {response.status_code}): {detail}")
    result = response.json()
    request_id = result.get("id") if isinstance(result, dict) else None
    if not isinstance(request_id, str) or not request_id:
        raise RuntimeError("Workspace API did not return a request ID")
    return request_id, marker


def inspect_request(engine: Engine, workspace: str, request_id: str) -> dict:
    with as_org(workspace):
        request = engine.store.get("request", request_id)
        if not request:
            raise RuntimeError("Submitted request was not found in nexops.docs")
        tasks = engine.orch.tasks(request_id)
        deliverables = engine.store.list("deliverable", request_id)
        events = engine.store.events(request_id)
        job = engine.store.get_job(workspace, request_id)
        audit_valid = engine.store.verify_audit()
    return {
        "request": request,
        "tasks": tasks,
        "deliverables": deliverables,
        "events": events,
        "job": job,
        "audit_valid": audit_valid,
    }


def verify_result(snapshot: dict, request_id: str) -> dict:
    request = snapshot["request"]
    tasks = snapshot["tasks"]
    deliverables = snapshot["deliverables"]
    events = snapshot["events"]

    if request.get("status") != "completed":
        task_states = {task.get("key"): task.get("status") for task in tasks}
        raise RuntimeError(f"Monitor did not complete; request={request.get('status')}, tasks={task_states}")

    task_map = {task.get("key"): task for task in tasks}
    if set(task_map) != EXPECTED_TASKS:
        raise RuntimeError(f"Unexpected monitor task set: {sorted(task_map)}")
    incomplete = {key: task_map[key].get("status") for key in EXPECTED_TASKS
                  if task_map[key].get("status") != "succeeded"}
    if incomplete:
        raise RuntimeError(f"Monitor tasks were not all successful: {incomplete}")

    report = next((item for item in deliverables
                   if item.get("kind") == "report" and item.get("status") == "final"), None)
    if not report or not isinstance(report.get("content"), str) or not report["content"].strip():
        raise RuntimeError("Final report document is missing or empty in nexops.docs")

    claim = next((event for event in events if event.get("type") == "job.claimed"), None)
    finish = next((event for event in events if event.get("type") == "job.finished"), None)
    if not claim:
        raise RuntimeError("No job.claimed audit event: the deployed worker may not include the Phase 1 lease instrumentation")
    lease_until = claim.get("data", {}).get("lease_until")
    if not isinstance(lease_until, (int, float)) or lease_until <= claim.get("ts", 0):
        raise RuntimeError("The recorded worker claim does not contain a valid future lease expiry")
    if not finish or finish.get("data", {}).get("request_status") != "completed":
        raise RuntimeError("No successful job.finished audit event was persisted")

    task_started = {event.get("data", {}).get("task") for event in events
                    if event.get("type") == "task.running"}
    task_succeeded = {event.get("data", {}).get("task") for event in events
                      if event.get("type") == "task.succeeded"}
    if task_started != EXPECTED_TASKS or task_succeeded != EXPECTED_TASKS:
        raise RuntimeError(
            f"Task audit events incomplete: started={sorted(task_started)}, succeeded={sorted(task_succeeded)}"
        )

    if not snapshot["audit_valid"]:
        raise RuntimeError("nexops.events hash-chain verification failed for this workspace")
    if snapshot["job"] is not None:
        raise RuntimeError("Completed request still has a queue row; inspect dirty/re-enqueue state")

    return {
        "request_id": request_id,
        "request_status": request["status"],
        "task_statuses": {key: task_map[key]["status"] for key in sorted(EXPECTED_TASKS)},
        "report_document_id": report["id"],
        "worker": claim.get("data", {}).get("worker"),
        "lease_seconds": claim.get("data", {}).get("lease_seconds"),
        "lease_until_epoch": lease_until,
        "claim_event": True,
        "finish_event": True,
        "audit_event_count": len(events),
        "workspace_audit_chain_valid": True,
        "queue_row_after_success": "absent (expected; completion removes the queue row)",
    }


def main() -> int:
    api_url = workspace_endpoint(required("PHASE1_API_URL"))
    token = required("PHASE1_BEARER_TOKEN")
    workspace = str(UUID(required("PHASE1_WORKSPACE_ID")))
    asset = str(UUID(required("PHASE1_ASSET_ID")))
    db_url = database_url()

    engine = Engine(db_url, tools={"crawl": owned_crawl})
    try:
        request_id, marker = submit_request(api_url, token, workspace, asset)
        print(json.dumps({"phase": 1, "marker": marker, "request_id": request_id,
                          "submitted_via": "authenticated POST /workspace",
                          "max_pages": 1}, sort_keys=True))

        deadline = time.monotonic() + int(os.getenv("PHASE1_TIMEOUT_SECONDS", "720"))
        worker_id = (
            f"phase1-github-actions-{os.getenv('GITHUB_RUN_ID', 'manual')}-"
            f"{os.getenv('GITHUB_RUN_ATTEMPT', '1')}"
        )

        while time.monotonic() < deadline:
            snapshot = inspect_request(engine, workspace, request_id)
            state = snapshot["request"].get("status")
            if state == "completed":
                result = verify_result(snapshot, request_id)
                result["marker"] = marker
                print(json.dumps(result, indent=2, sort_keys=True))
                return 0
            if state in TERMINAL_FAILURES:
                task_states = {task.get("key"): task.get("status") for task in snapshot["tasks"]}
                raise RuntimeError(f"Monitor reached non-success state {state}; tasks={task_states}")

            job = snapshot["job"]
            claimable = bool(job and (
                job.get("state") == "queued"
                or (job.get("state") == "leased"
                    and isinstance(job.get("lease_until"), (int, float))
                    and job["lease_until"] <= time.time())
            ))
            if claimable:
                claimed = asyncio.run(worker.run_one(
                    engine, worker_id, lease=120, org_id=workspace, request_id=request_id
                ))
                if not claimed:
                    time.sleep(1)
                continue

            time.sleep(2)

        snapshot = inspect_request(engine, workspace, request_id)
        state = snapshot["request"].get("status")
        job = snapshot["job"]
        raise TimeoutError(
            f"Phase 1 timed out. request_status={state}; "
            f"queue_state={(job or {}).get('state')}; "
            "the request was left intact for inspection and was not deleted."
        )
    finally:
        engine.store.db.close()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"PHASE 1 FAILED: {type(error).__name__}: {error}", file=sys.stderr)
        raise SystemExit(1)
