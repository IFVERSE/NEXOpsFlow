"""Loopback-only development API for the request brief workflow."""
import json
import os
import sqlite3
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from uuid import UUID, uuid4

from .engine import BRIEF_WORKFLOW, engine, registry


def database():
    path = Path(os.environ.get("NEXOPS_DEV_DB", ".nexops/operations.sqlite3"))
    path.parent.mkdir(parents=True, exist_ok=True)
    return sqlite3.connect(path)


def initialize():
    with closing(database()) as db, db:
        db.execute("""
            create table if not exists requests (
                submission_id text primary key,
                payload text not null
            )
        """)


def submit(submission_id: str, title: str, description: str, priority: str):
    with closing(database()) as db, db:
        db.execute("begin immediate")
        row = db.execute("select payload from requests where submission_id = ?", (submission_id,)).fetchone()
        if row:
            item = json.loads(row[0])
            if (item["title"], item["description"], item["priority"]) != (title, description, priority):
                return 409, {"error": "This submission ID already belongs to a different request."}
            return 200, item

        started = datetime.now(timezone.utc).isoformat()
        steps, values = engine.run(BRIEF_WORKFLOW, {"description": description})
        finished = datetime.now(timezone.utc).isoformat()
        succeeded = "brief" in values
        item = {
            "id": str(uuid4()),
            "title": title,
            "description": description,
            "priority": priority,
            "createdAt": started,
            "run": {
                "id": str(uuid4()),
                "workflowId": "request-brief@1",
                "status": "succeeded" if succeeded else "failed",
                "steps": steps,
            },
            "deliverable": {"title": "Request brief", "content": values["brief"]} if succeeded else None,
            "events": [
                {"type": "request.submitted", "at": started},
                {"type": "workflow.succeeded" if succeeded else "workflow.failed", "at": finished},
            ],
        }
        db.execute("insert into requests values (?, ?)", (submission_id, json.dumps(item)))
        return 201, item


class Handler(BaseHTTPRequestHandler):
    timeout = 10

    def loopback_host(self):
        port = self.server.server_address[1]
        return self.headers.get("Host") in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def respond(self, status, data):
        content = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_GET(self):
        if not self.loopback_host():
            return self.respond(403, {"error": "Use the local execution address."})
        if self.path != "/v1/operations":
            return self.respond(404, {"error": "Endpoint unavailable."})
        with closing(database()) as db:
            rows = db.execute("select payload from requests order by rowid desc limit 25").fetchall()
        self.respond(200, {"source": "local_execution", "tools": registry.catalog(),
                           "requests": [json.loads(row[0]) for row in rows]})

    def do_POST(self):
        if not self.loopback_host():
            return self.respond(403, {"error": "Use the local execution address."})
        if self.path != "/v1/operations":
            return self.respond(404, {"error": "Endpoint unavailable."})
        if self.headers.get_content_type() != "application/json":
            return self.respond(415, {"error": "Send application/json."})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 65536:
                return self.respond(413, {"error": "Request body exceeds 64 KiB or is empty."})
            body = json.loads(self.rfile.read(size))
            submission_id = str(UUID(body["submissionId"]))
            title, description, priority = (body[key].strip() for key in ("title", "description", "priority"))
            if not 1 <= len(title) <= 120 or not 1 <= len(description) <= 4000:
                raise ValueError
            if priority not in {"low", "normal", "high", "urgent"}:
                raise ValueError
            # Reject escaped lone surrogate characters before storing or displaying text.
            title.encode()
            description.encode()
        except (ValueError, KeyError, TypeError, AttributeError):
            return self.respond(400, {"error": "Enter a title, description and valid priority."})
        self.respond(*submit(submission_id, title, description, priority))


if __name__ == "__main__":
    initialize()
    port = int(os.environ.get("NEXOPS_DEV_PORT", "8765"))
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        print(f"NEXOpsFlow local execution API listening on port {port}", flush=True)
        server.serve_forever()
