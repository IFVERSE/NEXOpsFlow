import hashlib
import sqlite3

import pytest

from intelligence.nexops.migrate_sqlite import migrate_sqlite_to_postgres


def _legacy_database(path):
    db = sqlite3.connect(path)
    db.executescript("""
        create table docs(org_id text, kind text, id text, request_id text, data text);
        create table events(seq integer primary key, org_id text, ts real, request_id text,
                           actor text, type text, data text, prev text, hash text);
        create table jobs(org_id text, request_id text, state text, worker text,
                          lease_until real, dirty integer, queued real);
        create table members(org_id text, user_id text, role text);
    """)
    db.execute("insert into docs values(?,?,?,?,?)",
               ("org-a", "request", "req-1", None, '{"text":"check sitemap"}'))
    db.execute("insert into docs values(?,?,?,?,?)",
               ("org-a", "tool_execution", "run-1", None, '{"tool":"seo_audit"}'))
    db.execute("insert into events values(?,?,?,?,?,?,?,?,?)",
               (1, "org-a", 1700000000.0, "req-1", "user-1", "request.created", "{}", "", "abc"))
    db.execute("insert into jobs values(?,?,?,?,?,?,?)",
               ("org-a", "req-1", "leased", "old-worker", 1700000100.0, 0, 1700000000.0))
    db.execute("insert into members values(?,?,?)", ("org-a", "user-1", "admin"))
    db.commit()
    db.close()


def test_sqlite_history_dry_run_counts_all_query_and_execution_records(tmp_path):
    source = tmp_path / "nexops.db"
    _legacy_database(source)
    before = hashlib.sha256(source.read_bytes()).hexdigest()

    result = migrate_sqlite_to_postgres(
        str(source), "postgresql://example.invalid/nexops", dry_run=True
    )

    assert result == {
        "docs_imported": 0, "docs_skipped": 0,
        "events_imported": 0, "events_skipped": 0,
        "jobs_imported": 0, "jobs_skipped": 0,
        "members_imported": 0, "members_skipped": 0,
        "source_docs": 2, "source_events": 1, "source_jobs": 1,
        "source_members": 1, "dry_run": True,
    }
    assert hashlib.sha256(source.read_bytes()).hexdigest() == before


def test_sqlite_history_migration_rejects_missing_source(tmp_path):
    with pytest.raises(FileNotFoundError):
        migrate_sqlite_to_postgres(
            str(tmp_path / "missing.db"), "postgresql://example.invalid/nexops", dry_run=True
        )


def test_sqlite_history_migration_requires_postgres_target(tmp_path):
    source = tmp_path / "nexops.db"
    _legacy_database(source)
    with pytest.raises(ValueError, match="PostgreSQL"):
        migrate_sqlite_to_postgres(str(source), "sqlite:///other.db", dry_run=True)
