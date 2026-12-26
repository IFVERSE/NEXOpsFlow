import json
import sqlite3
from uuid import uuid4

import pytest

from intelligence.nexops.migrate_operations import load_local_requests


def _local_db(path):
    request_id, run_id, submission_id = str(uuid4()), str(uuid4()), str(uuid4())
    item = {
        "id": request_id,
        "title": "Review the updated sitemap",
        "description": "Validate recent sitemap and robots changes.",
        "priority": "normal",
        "createdAt": "2026-12-26T01:00:00+00:00",
        "run": {
            "id": run_id, "workflowId": "request-brief@1", "status": "succeeded",
            "steps": [
                {"toolId": "normalize-request@1", "status": "succeeded"},
                {"toolId": "format-brief@1", "status": "succeeded"},
            ],
        },
        "deliverable": {"title": "Request brief", "content": "A concise implementation brief."},
        "events": [
            {"type": "request.submitted", "at": "2026-12-26T01:00:00+00:00"},
            {"type": "workflow.succeeded", "at": "2026-12-26T01:00:01+00:00"},
        ],
    }
    db = sqlite3.connect(path)
    db.execute("create table requests (submission_id text primary key, payload text not null)")
    db.execute("insert into requests values (?,?)", (submission_id, json.dumps(item)))
    db.commit()
    db.close()
    return request_id, run_id, submission_id


def test_load_local_request_history_preserves_request_run_steps_and_events(tmp_path):
    source = tmp_path / "operations.sqlite3"
    request_id, run_id, submission_id = _local_db(source)

    records = load_local_requests(str(source))

    assert len(records) == 1
    record = records[0]
    assert record["id"] == request_id
    assert record["run_id"] == run_id
    assert record["submission_id"] == submission_id
    assert len(record["steps"]) == 2
    assert len(record["events"]) == 2
    assert record["deliverable"]["content"] == "A concise implementation brief."


def test_local_request_history_rejects_missing_database(tmp_path):
    with pytest.raises(FileNotFoundError):
        load_local_requests(str(tmp_path / "missing.sqlite3"))


def test_local_request_history_rejects_malformed_payload(tmp_path):
    source = tmp_path / "operations.sqlite3"
    db = sqlite3.connect(source)
    db.execute("create table requests (submission_id text primary key, payload text not null)")
    db.execute("insert into requests values (?,?)", (str(uuid4()), "{not-json"))
    db.commit()
    db.close()

    with pytest.raises(ValueError, match="Invalid local request record"):
        load_local_requests(str(source))
