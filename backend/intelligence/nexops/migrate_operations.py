"""Import local Request Centre SQLite history into Supabase's public operations tables.

Local records have no authenticated owner or organization. The operator must explicitly
map them to an existing Supabase organization and user who is already a member.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import UUID, uuid5

DELIVERABLE_NAMESPACE = "nexops-local-request-import"


def load_local_requests(source_path: str) -> list[dict[str, Any]]:
    source = Path(source_path).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(f"Local Request Centre database not found: {source}")
    uri = source.as_uri() + "?mode=ro"
    with sqlite3.connect(uri, uri=True) as db:
        tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if "requests" not in tables:
            raise ValueError("SQLite database does not contain the local Request Centre requests table.")
        rows = db.execute("SELECT submission_id,payload FROM requests ORDER BY rowid").fetchall()

    records = []
    for submission_id, payload in rows:
        try:
            item = json.loads(payload)
            request_id = str(UUID(item["id"]))
            run = item["run"]
            run_id = str(UUID(run["id"]))
            submission = str(UUID(submission_id))
            created_at = item["createdAt"]
            title = str(item["title"]).strip()
            description = str(item["description"]).strip()
            priority = item["priority"]
            status = run["status"]
            workflow_id = run["workflowId"]
            steps = run.get("steps") or []
            events = item.get("events") or []
            deliverable = item.get("deliverable")
        except (ValueError, TypeError, KeyError, AttributeError) as error:
            raise ValueError(f"Invalid local request record at submission {submission_id!r}.") from error

        if not (1 <= len(title) <= 120 and 1 <= len(description) <= 4000):
            raise ValueError(f"Local request {request_id} has invalid title or description.")
        if priority not in {"low", "normal", "high", "urgent"}:
            raise ValueError(f"Local request {request_id} has an unsupported priority.")
        if status not in {"queued", "running", "succeeded", "failed"} or workflow_id != "request-brief@1":
            raise ValueError(f"Local request {request_id} has an unsupported workflow status or type.")
        if not isinstance(steps, list) or not isinstance(events, list):
            raise ValueError(f"Local request {request_id} has malformed workflow history.")
        for step in steps:
            if (not isinstance(step, dict) or not isinstance(step.get("toolId"), str)
                    or step.get("status") not in {"pending", "running", "succeeded", "failed", "skipped"}):
                raise ValueError(f"Local request {request_id} contains an invalid workflow step.")
        if deliverable is not None and (
            not isinstance(deliverable, dict) or not isinstance(deliverable.get("title"), str)
            or not isinstance(deliverable.get("content"), str)
        ):
            raise ValueError(f"Local request {request_id} contains an invalid deliverable.")
        try:
            datetime.fromisoformat(str(created_at).replace("Z", "+00:00"))
        except ValueError as error:
            raise ValueError(f"Local request {request_id} has an invalid creation timestamp.") from error
        for event in events:
            if (not isinstance(event, dict) or not isinstance(event.get("type"), str)
                    or ("at" in event and not isinstance(event["at"], str))):
                raise ValueError(f"Local request {request_id} contains an invalid event.")
        records.append({
            "submission_id": submission, "id": request_id, "title": title, "description": description,
            "priority": priority, "created_at": created_at, "run": run, "run_id": run_id,
            "steps": steps, "events": events, "deliverable": deliverable,
        })
    return records


def import_local_requests(source_path: str, target_url: str, organization_id: str,
                          user_id: str, dry_run: bool = False) -> dict:
    organization = str(UUID(organization_id))
    actor = str(UUID(user_id))
    records = load_local_requests(source_path)
    if not target_url.startswith(("postgres://", "postgresql://")):
        raise ValueError("Target must be a Supabase PostgreSQL connection URL.")

    import psycopg

    result = {
        "source_requests": len(records), "requests_imported": 0, "duplicate_submissions_skipped": 0,
        "runs_imported": 0, "tool_steps_imported": 0, "deliverables_imported": 0,
        "events_imported": 0, "dry_run": bool(dry_run),
    }
    with psycopg.connect(target_url) as db:
        with db.transaction():
            membership = db.execute(
                "SELECT 1 FROM public.organization_memberships WHERE organization_id=%s AND user_id=%s",
                (organization, actor),
            ).fetchone()
            if not membership:
                raise PermissionError(
                    "The selected Supabase user must already belong to the target organization before import."
                )
            required = db.execute(
                "SELECT to_regclass('public.operational_requests'), to_regclass('public.workflow_runs'), "
                "to_regclass('public.tool_runs'), to_regclass('public.execution_deliverables'), "
                "to_regclass('public.execution_events'), "
                "to_regclass('nexopsflow_private.sqlite_request_import_events')"
            ).fetchone()
            if not all(required):
                raise RuntimeError("Apply the Request Centre and local-import Supabase migrations first.")

            if dry_run:
                for item in records:
                    existing = db.execute(
                        "SELECT id,title,description,priority FROM public.operational_requests "
                        "WHERE organization_id=%s AND requested_by=%s AND submission_id=%s",
                        (organization, actor, item["submission_id"]),
                    ).fetchone()
                    if existing and (str(existing[0]) != item["id"] or existing[1:] !=
                                     (item["title"], item["description"], item["priority"])):
                        result["duplicate_submissions_skipped"] += 1
                        continue
                    if not existing:
                        by_id = db.execute(
                            "SELECT organization_id,requested_by,submission_id,title,description,priority "
                            "FROM public.operational_requests WHERE id=%s", (item["id"],)
                        ).fetchone()
                        if by_id:
                            if tuple(map(str, by_id[:3])) != (organization, actor, item["submission_id"]) or by_id[3:] != (
                                item["title"], item["description"], item["priority"]
                            ):
                                raise ValueError(f"Request ID collision for local request {item['id']}.")
                        else:
                            result["requests_imported"] += 1
                    run = item["run"]
                    old_run = db.execute("SELECT request_id,workflow_id FROM public.workflow_runs WHERE id=%s",
                                          (item["run_id"],)).fetchone()
                    if old_run and tuple(map(str, old_run)) != (item["id"], run["workflowId"]):
                        raise ValueError(f"Workflow run ID collision for local request {item['id']}.")
                    if not old_run:
                        result["runs_imported"] += 1
                    for position, _step in enumerate(item["steps"]):
                        present = db.execute("SELECT 1 FROM public.tool_runs WHERE run_id=%s AND position=%s",
                                             (item["run_id"], position)).fetchone()
                        if not present:
                            result["tool_steps_imported"] += 1
                    deliverable = item["deliverable"]
                    if deliverable:
                        content_hash = hashlib.sha256(deliverable["content"].encode("utf-8")).hexdigest()
                        deliverable_id = str(uuid5(UUID(item["run_id"]),
                            f"{DELIVERABLE_NAMESPACE}:{deliverable['title']}:{content_hash}"))
                        present = db.execute("SELECT 1 FROM public.execution_deliverables WHERE id=%s",
                                             (deliverable_id,)).fetchone()
                        if not present:
                            result["deliverables_imported"] += 1
                    for index, _event in enumerate(item["events"]):
                        present = db.execute(
                            "SELECT 1 FROM nexopsflow_private.sqlite_request_import_events "
                            "WHERE source_request_id=%s AND source_event_index=%s",
                            (item["id"], index),
                        ).fetchone()
                        if not present:
                            result["events_imported"] += 1
                return result

            for item in records:
                existing = db.execute(
                    "SELECT id,title,description,priority FROM public.operational_requests "
                    "WHERE organization_id=%s AND requested_by=%s AND submission_id=%s",
                    (organization, actor, item["submission_id"]),
                ).fetchone()
                if existing:
                    if (str(existing[0]) != item["id"] or existing[1:] !=
                            (item["title"], item["description"], item["priority"])):
                        result["duplicate_submissions_skipped"] += 1
                        continue
                    request_id = str(existing[0])
                else:
                    by_id = db.execute(
                        "SELECT organization_id,requested_by,submission_id,title,description,priority "
                        "FROM public.operational_requests WHERE id=%s", (item["id"],)
                    ).fetchone()
                    if by_id:
                        if tuple(map(str, by_id[:3])) != (organization, actor, item["submission_id"]) or by_id[3:] != (
                            item["title"], item["description"], item["priority"]
                        ):
                            raise ValueError(f"Request ID collision for local request {item['id']}.")
                        request_id = item["id"]
                    else:
                        db.execute(
                            "INSERT INTO public.operational_requests "
                            "(id,organization_id,requested_by,submission_id,title,description,priority,created_at) "
                            "VALUES(%s,%s,%s,%s,%s,%s,%s,%s)",
                            (item["id"], organization, actor, item["submission_id"], item["title"],
                             item["description"], item["priority"], item["created_at"]),
                        )
                        request_id = item["id"]
                        result["requests_imported"] += 1

                run = item["run"]
                existing_run = db.execute(
                    "SELECT request_id,workflow_id,status FROM public.workflow_runs WHERE id=%s",
                    (item["run_id"],),
                ).fetchone()
                if existing_run:
                    if tuple(map(str, existing_run[:2])) != (request_id, run["workflowId"]):
                        raise ValueError(f"Workflow run ID collision for local request {item['id']}.")
                else:
                    db.execute(
                        "INSERT INTO public.workflow_runs(id,request_id,workflow_id,status,created_at) "
                        "VALUES(%s,%s,%s,%s,%s)",
                        (item["run_id"], request_id, run["workflowId"], run["status"], item["created_at"]),
                    )
                    result["runs_imported"] += 1

                for position, step in enumerate(item["steps"]):
                    cursor = db.execute(
                        "INSERT INTO public.tool_runs(run_id,position,tool_id,status) VALUES(%s,%s,%s,%s) "
                        "ON CONFLICT(run_id,position) DO NOTHING",
                        (item["run_id"], position, step["toolId"], step["status"]),
                    )
                    result["tool_steps_imported"] += cursor.rowcount

                deliverable = item["deliverable"]
                if deliverable:
                    content_hash = hashlib.sha256(deliverable["content"].encode("utf-8")).hexdigest()
                    deliverable_id = str(uuid5(UUID(item["run_id"]),
                        f"{DELIVERABLE_NAMESPACE}:{deliverable['title']}:{content_hash}"))
                    cursor = db.execute(
                        "INSERT INTO public.execution_deliverables(id,run_id,title,content) VALUES(%s,%s,%s,%s) "
                        "ON CONFLICT(id) DO NOTHING",
                        (deliverable_id, item["run_id"], deliverable["title"], deliverable["content"]),
                    )
                    result["deliverables_imported"] += cursor.rowcount

                for index, event in enumerate(item["events"]):
                    if not isinstance(event, dict) or not isinstance(event.get("type"), str):
                        raise ValueError(f"Local request {item['id']} has an invalid event.")
                    seen = db.execute(
                        "SELECT 1 FROM nexopsflow_private.sqlite_request_import_events "
                        "WHERE source_request_id=%s AND source_event_index=%s",
                        (item["id"], index),
                    ).fetchone()
                    if seen:
                        continue
                    occurred_at = event.get("at") or item["created_at"]
                    actor_id = actor if event["type"] == "request.submitted" else None
                    inserted = db.execute(
                        "INSERT INTO public.execution_events(request_id,actor_id,event_type,occurred_at) "
                        "VALUES(%s,%s,%s,%s) RETURNING id",
                        (request_id, actor_id, event["type"], occurred_at),
                    ).fetchone()
                    db.execute(
                        "INSERT INTO nexopsflow_private.sqlite_request_import_events "
                        "(source_request_id,source_event_index,imported_event_id) VALUES(%s,%s,%s)",
                        (item["id"], index, inserted[0]),
                    )
                    result["events_imported"] += 1

    return result


def main() -> None:
    parser = argparse.ArgumentParser(description="Import local Request Centre history into Supabase.")
    parser.add_argument("--source", required=True, help="Path to .nexops/operations.sqlite3.")
    parser.add_argument("--organization-id", required=True, help="Destination Supabase organization UUID.")
    parser.add_argument("--user-id", required=True, help="Supabase Auth UUID to own the imported requests.")
    parser.add_argument("--dry-run", action="store_true", help="Validate mapping and count records without writing.")
    args = parser.parse_args()

    import os
    target = os.getenv("DATABASE_ADMIN_URL")
    if not target:
        raise SystemExit("Set DATABASE_ADMIN_URL to the Supabase Postgres admin connection string.")
    print(json.dumps(import_local_requests(
        args.source, target, args.organization_id, args.user_id, args.dry_run
    ), indent=2))


if __name__ == "__main__":
    main()
