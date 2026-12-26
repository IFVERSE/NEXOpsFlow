"""One-way, idempotent import of a legacy SQLite NEXOps store into Supabase Postgres.

Run from backend/intelligence:
  python -m nexops migrate-sqlite --source /path/to/nexops.db [--dry-run]

The source is opened read-only and is never deleted or modified.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
from pathlib import Path
from typing import Any


def _stable_hash(value: Any) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True, default=str).encode("utf-8")).hexdigest()


def _tables(db: sqlite3.Connection) -> set[str]:
    return {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def _rows(db: sqlite3.Connection, table: str, order: str | None = None) -> list[dict]:
    columns = {row[1] for row in db.execute(f"PRAGMA table_info({table})")}
    if not columns:
        return []
    ordering = f" ORDER BY {order}" if order == "rowid" or (order and order in columns) else ""
    cursor = db.execute(f"SELECT * FROM {table}{ordering}")
    names = [item[0] for item in cursor.description]
    return [dict(zip(names, row)) for row in cursor.fetchall()]


def migrate_sqlite_to_postgres(source_path: str, target_url: str, dry_run: bool = False) -> dict:
    source = Path(source_path).expanduser().resolve()
    if not source.is_file():
        raise FileNotFoundError(f"SQLite source file does not exist: {source}")
    if not target_url.startswith(("postgres://", "postgresql://")):
        raise ValueError("Target must be a Supabase PostgreSQL connection URL.")

    import psycopg

    uri = source.as_uri() + "?mode=ro"
    counts = {"docs_imported": 0, "docs_skipped": 0, "events_imported": 0,
              "events_skipped": 0, "jobs_imported": 0, "jobs_skipped": 0,
              "members_imported": 0, "members_skipped": 0}

    with sqlite3.connect(uri, uri=True) as local:
        local.row_factory = sqlite3.Row
        tables = _tables(local)
        source_docs = _rows(local, "docs", "rowid") if "docs" in tables else []
        source_events = _rows(local, "events", "seq") if "events" in tables else []
        source_jobs = _rows(local, "jobs") if "jobs" in tables else []
        source_members = _rows(local, "members") if "members" in tables else []

    counts["source_docs"] = len(source_docs)
    counts["source_events"] = len(source_events)
    counts["source_jobs"] = len(source_jobs)
    counts["source_members"] = len(source_members)
    if dry_run:
        counts["dry_run"] = True
        return counts

    with psycopg.connect(target_url) as target:
        with target.transaction():
            ready = target.execute("SELECT to_regclass('nexops.docs'), to_regclass('nexops.events'), "
                                   "to_regclass('nexops.jobs'), to_regclass('nexops.members'), "
                                   "to_regclass('nexops.sqlite_imported_event_hashes')").fetchone()
            if not all(ready):
                raise RuntimeError(
                    "Supabase NEXOps schema is incomplete. Apply the repository Supabase migrations "
                    "before importing SQLite history."
                )

            for row in source_docs:
                required = ("org_id", "kind", "id", "data")
                if any(row.get(key) is None for key in required):
                    raise ValueError("SQLite docs contains a row without org_id, kind, id or data.")
                result = target.execute(
                    "INSERT INTO nexops.docs(org_id,kind,id,request_id,data) VALUES(%s,%s,%s,%s,%s) "
                    "ON CONFLICT(org_id,kind,id) DO NOTHING",
                    (row["org_id"], row["kind"], row["id"], row.get("request_id"), row["data"]),
                )
                counts["docs_imported" if result.rowcount else "docs_skipped"] += 1

            latest_hash: dict[str, str] = {}
            for row in source_events:
                org = row.get("org_id")
                if not org:
                    raise ValueError("SQLite events contains a row without org_id.")
                source_hash = row.get("hash") or _stable_hash([
                    org, row.get("seq"), row.get("ts"), row.get("request_id"),
                    row.get("actor"), row.get("type"), row.get("data"),
                ])
                exists = target.execute(
                    "SELECT 1 FROM nexops.sqlite_imported_event_hashes WHERE org_id=%s AND source_hash=%s",
                    (org, source_hash),
                ).fetchone()
                if exists:
                    counts["events_skipped"] += 1
                    continue
                if org not in latest_hash:
                    previous = target.execute(
                        "SELECT hash FROM nexops.events WHERE org_id=%s ORDER BY seq DESC LIMIT 1",
                        (org,),
                    ).fetchone()
                    latest_hash[org] = previous[0] if previous else ""
                previous = latest_hash[org]
                timestamp = row.get("ts")
                request_id, actor, event_type = row.get("request_id"), row.get("actor"), row.get("type")
                data = row.get("data") or "{}"
                event_hash = _stable_hash([org, previous, timestamp, request_id, actor, event_type, data])
                inserted = target.execute(
                    "INSERT INTO nexops.events(org_id,ts,request_id,actor,type,data,prev,hash) "
                    "VALUES(%s,%s,%s,%s,%s,%s,%s,%s) RETURNING seq",
                    (org, timestamp, request_id, actor, event_type, data, previous, event_hash),
                ).fetchone()
                target.execute(
                    "INSERT INTO nexops.sqlite_imported_event_hashes(org_id,source_hash,imported_seq) "
                    "VALUES(%s,%s,%s) ON CONFLICT(org_id,source_hash) DO NOTHING",
                    (org, source_hash, inserted[0]),
                )
                latest_hash[org] = event_hash
                counts["events_imported"] += 1

            for row in source_jobs:
                required = ("org_id", "request_id")
                if any(row.get(key) is None for key in required):
                    counts["jobs_skipped"] += 1
                    continue
                # Never restore an old worker lease. Unfinished jobs re-enter the durable queue.
                result = target.execute(
                    "INSERT INTO nexops.jobs(org_id,request_id,state,worker,lease_until,dirty,queued) "
                    "VALUES(%s,%s,'queued',NULL,NULL,0,%s) ON CONFLICT(org_id,request_id) DO NOTHING",
                    (row["org_id"], row["request_id"], row.get("queued")),
                )
                counts["jobs_imported" if result.rowcount else "jobs_skipped"] += 1

            for row in source_members:
                if any(row.get(key) is None for key in ("org_id", "user_id", "role")):
                    counts["members_skipped"] += 1
                    continue
                result = target.execute(
                    "INSERT INTO nexops.members(org_id,user_id,role) VALUES(%s,%s,%s) "
                    "ON CONFLICT(org_id,user_id) DO NOTHING",
                    (row["org_id"], row["user_id"], row["role"]),
                )
                counts["members_imported" if result.rowcount else "members_skipped"] += 1

    counts["dry_run"] = False
    return counts


def main() -> None:
    parser = argparse.ArgumentParser(description="Import a local NEXOps SQLite history database into Supabase Postgres.")
    parser.add_argument("--source", required=True, help="Path to the legacy nexops.db SQLite file.")
    parser.add_argument("--dry-run", action="store_true", help="Count source records without writing to Supabase.")
    args = parser.parse_args()

    import os
    target = os.getenv("DATABASE_ADMIN_URL")
    if not target:
        raise SystemExit("Set DATABASE_ADMIN_URL to the Supabase Postgres admin connection string. Do not use the public anon key.")
    result = migrate_sqlite_to_postgres(args.source, target, args.dry_run)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
