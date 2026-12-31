"""Persistence on SQLite (one machine) or Postgres (many workers), scoped by organisation.
Every state change also writes a hash-chained audit event (one chain per organisation)."""
from __future__ import annotations
import contextvars, hashlib, json, os, sqlite3, threading, time, uuid
from contextlib import contextmanager
from pathlib import Path

ORG: contextvars.ContextVar[str | None] = contextvars.ContextVar("org", default=None)     # None = system
LEASE: contextvars.ContextVar[tuple | None] = contextvars.ContextVar("lease", default=None)

SQLITE = """
CREATE TABLE IF NOT EXISTS docs(org_id TEXT, kind TEXT, id TEXT, request_id TEXT, data TEXT, PRIMARY KEY(org_id,kind,id));
CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, org_id TEXT, ts REAL, request_id TEXT,
  actor TEXT, type TEXT, data TEXT, prev TEXT, hash TEXT);
CREATE TABLE IF NOT EXISTS jobs(org_id TEXT, request_id TEXT, state TEXT, worker TEXT, lease_until REAL,
  dirty INTEGER DEFAULT 0, queued REAL, PRIMARY KEY(org_id,request_id));
CREATE TABLE IF NOT EXISTS members(org_id TEXT, user_id TEXT, role TEXT, PRIMARY KEY(org_id,user_id));
"""

def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"

def digest(obj) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()

def current_org() -> str:
    return ORG.get() or "local"

@contextmanager
def as_org(org: str | None):
    token = ORG.set(org)
    try:
        yield
    finally:
        ORG.reset(token)

class Store:
    def __init__(self, url: str = "nexops.db"):
        self.pg = url.startswith(("postgres://", "postgresql://"))
        self.lock, self.depth = threading.RLock(), 0
        if self.pg:
            import psycopg
            self._connect = lambda: psycopg.connect(url, autocommit=True, prepare_threshold=None)  # pooler-safe
            self.db = self._connect()
            if not self.db.execute("SELECT to_regclass('nexops.members')").fetchone()[0]:
                raise RuntimeError("database not initialised: run `python -m nexops migrate`")
        else:
            self.db = sqlite3.connect(url, check_same_thread=False, isolation_level=None, timeout=30)
            self.db.execute("PRAGMA journal_mode=WAL")
            cols = [r[1] for r in self.db.execute("PRAGMA table_info(docs)")]
            if cols and "org_id" not in cols:
                raise RuntimeError(f"{url} was made by the previous version; move it aside and restart")
            self.db.executescript(SQLITE)

    @staticmethod
    def migrate(admin_url: str) -> None:
        import psycopg
        with psycopg.connect(admin_url, autocommit=True) as c:
            c.execute((Path(__file__).parent / "schema.sql").read_text())

    def _q(self, sql: str, args=()):
        if self.pg:
            sql = sql.replace("?", "%s")
            for t in ("docs", "events", "jobs", "members"):
                for kw in ("FROM ", "INTO ", "UPDATE "):
                    sql = sql.replace(f"{kw}{t}", f"{kw}nexops.{t}")
        return self.db.execute(sql, args)

    @contextmanager
    def transaction(self, key: str | None = None):
        """Re-entrant. `key` serialises everyone, in any process, working on the same thing."""
        with self.lock:
            outer = self.depth == 0
            if outer:
                if self.pg and self.db.closed:            # database restarted: reconnect
                    self.db = self._connect()
                self.db.execute("BEGIN" if self.pg else "BEGIN IMMEDIATE")
            self.depth += 1
            try:
                if self.pg:
                    self.db.execute("SELECT set_config('nexops.org', %s, true)", (ORG.get() or "*",))
                    if key:
                        self.db.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (key,))
                yield
            except BaseException:
                self.depth -= 1
                if outer:
                    self.db.execute("ROLLBACK")
                raise
            self.depth -= 1
            if outer:
                self.db.execute("COMMIT")

    def _scope(self) -> tuple[str, list]:
        return (" AND org_id=?", [ORG.get()]) if ORG.get() else ("", [])

    # ---- documents -------------------------------------------------------
    def put(self, kind: str, doc: dict) -> dict:
        with self.transaction():
            self._q("INSERT INTO docs(org_id,kind,id,request_id,data) VALUES(?,?,?,?,?) "
                    "ON CONFLICT(org_id,kind,id) DO UPDATE SET data=excluded.data",
                    (current_org(), kind, doc["id"], doc.get("request_id"), json.dumps(doc)))
        return doc

    def get(self, kind: str, id: str) -> dict | None:
        where, args = self._scope()
        with self.transaction():
            row = self._q("SELECT data FROM docs WHERE kind=? AND id=?" + where, [kind, id, *args]).fetchone()
        return json.loads(row[0]) if row else None

    def list(self, kind: str, request_id: str | None = None) -> list[dict]:
        where, args = self._scope()
        sql, params = "SELECT data FROM docs WHERE kind=?" + where, [kind, *args]
        if request_id:
            sql, params = sql + " AND request_id=?", params + [request_id]
        with self.transaction():
            rows = self._q(sql + (" ORDER BY seq" if self.pg else " ORDER BY rowid"), params).fetchall()
        return [json.loads(r[0]) for r in rows]

    def delete(self, kind: str, id: str) -> None:
        where, args = self._scope()
        with self.transaction():
            self._q("DELETE FROM docs WHERE kind=? AND id=?" + where, [kind, id, *args])

    def orgs(self) -> list[str]:
        """Organisations with any data or members ('_' names are reserved for the platform)."""
        with as_org(None), self.transaction():
            rows = self._q("SELECT org_id FROM docs UNION SELECT org_id FROM members").fetchall()
        return sorted(r[0] for r in rows if not r[0].startswith("_"))

    def queue_depth(self) -> dict:
        with as_org(None), self.transaction():
            return dict(self._q("SELECT state, count(*) FROM jobs GROUP BY state").fetchall())

    # ---- audit -----------------------------------------------------------
    def log(self, request_id: str | None, actor: str, type: str, /, **data) -> None:
        org = current_org()
        with self.transaction(key=f"audit:{org}"):
            row = self._q("SELECT hash FROM events WHERE org_id=? ORDER BY seq DESC LIMIT 1", (org,)).fetchone()
            prev, ts, body = (row[0] if row else ""), time.time(), json.dumps(data, sort_keys=True, default=str)
            h = digest([org, prev, ts, request_id, actor, type, body])
            self._q("INSERT INTO events(org_id,ts,request_id,actor,type,data,prev,hash) VALUES(?,?,?,?,?,?,?,?)",
                    (org, ts, request_id, actor, type, body, prev, h))

    def events(self, request_id: str | None = None, after: int = 0) -> list[dict]:
        where, args = self._scope()
        sql, params = "SELECT seq,ts,request_id,actor,type,data FROM events WHERE seq>?" + where, [after, *args]
        if request_id:
            sql, params = sql + " AND request_id=?", params + [request_id]
        with self.transaction():
            rows = self._q(sql + " ORDER BY seq", params).fetchall()
        return [dict(zip(("seq", "ts", "request_id", "actor", "type"), r[:5]), data=json.loads(r[5])) for r in rows]

    def verify_audit(self) -> bool:
        org, prev = current_org(), ""
        with self.transaction():
            rows = self._q("SELECT ts,request_id,actor,type,data,prev,hash FROM events WHERE org_id=? ORDER BY seq",
                           (org,)).fetchall()
        for ts, rid, actor, type, body, p, h in rows:
            if p != prev or digest([org, prev, ts, rid, actor, type, body]) != h:
                return False
            prev = h
        return True

    # ---- job queue: one job per request, held by one worker at a time -------
    def queue_states(self) -> dict:
        """Workspace-local queue state, without exposing worker identities."""
        with self.transaction():
            return dict(self._q("SELECT request_id,state FROM jobs WHERE org_id=?", (current_org(),)).fetchall())

    def enqueue(self, request_id: str) -> None:
        with self.transaction():
            self._q("INSERT INTO jobs(org_id,request_id,state,queued) VALUES(?,?,'queued',?) "
                    "ON CONFLICT(org_id,request_id) DO UPDATE SET dirty=1", (current_org(), request_id, time.time()))

    def claim(self, worker: str, lease: float = 60, *, org_id: str | None = None,
              request_id: str | None = None) -> tuple[str, str] | None:
        """Claim the oldest eligible job, or exactly one request when both filters are supplied."""
        if (org_id is None) != (request_id is None):
            raise ValueError("org_id and request_id must be supplied together")
        now = time.time()
        where = "(state='queued' OR lease_until<?)"
        params = [now]
        if org_id is not None:
            where += " AND org_id=? AND request_id=?"
            params.extend((org_id, request_id))
        with as_org(None), self.transaction():
            row = self._q("SELECT org_id,request_id FROM jobs WHERE " + where + " ORDER BY queued "
                          "LIMIT 1" + (" FOR UPDATE SKIP LOCKED" if self.pg else ""), params).fetchone()
            if row:
                self._q("UPDATE jobs SET state='leased', worker=?, lease_until=?, dirty=0 WHERE org_id=? AND request_id=?",
                        (worker, now + lease, *row))
        return (row[0], row[1]) if row else None

    def get_job(self, org_id: str, request_id: str) -> dict | None:
        """Read lease metadata for one request inside its organisation policy scope."""
        with as_org(org_id), self.transaction():
            row = self._q("SELECT state,worker,lease_until,queued,dirty FROM jobs "
                          "WHERE org_id=? AND request_id=?", (org_id, request_id)).fetchone()
        if not row:
            return None
        return dict(zip(("state", "worker", "lease_until", "queued", "dirty"), row))

    def heartbeat(self, org: str, rid: str, worker: str, lease: float = 60) -> bool:
        with as_org(None), self.transaction():
            cur = self._q("UPDATE jobs SET lease_until=? WHERE org_id=? AND request_id=? AND worker=?",
                          (time.time() + lease, org, rid, worker))
            return cur.rowcount == 1

    def finish(self, org: str, rid: str, worker: str) -> None:
        with as_org(None), self.transaction():
            # new work arrived while we were running -> back on the queue, otherwise remove
            self._q("UPDATE jobs SET state='queued', worker=NULL, lease_until=NULL, queued=? "
                    "WHERE org_id=? AND request_id=? AND worker=? AND dirty=1", (time.time(), org, rid, worker))
            self._q("DELETE FROM jobs WHERE org_id=? AND request_id=? AND worker=? AND state='leased'", (org, rid, worker))

    def still_mine(self) -> bool:
        """Fencing: a worker that lost its lease must not write results."""
        held = LEASE.get()
        if not held:
            return True
        with self.transaction():
            row = self._q("SELECT worker FROM jobs WHERE org_id=? AND request_id=?" +
                          (" FOR UPDATE" if self.pg else ""), held[:2]).fetchone()
        return bool(row and row[0] == held[2])

    # ---- membership ---------------------------------------------------------
    def add_member(self, org: str, user_id: str, role: str) -> None:
        if role not in ("requester", "approver", "admin"):
            raise ValueError("role must be requester, approver or admin")
        if org.startswith("_"):
            raise ValueError("organisation names starting with _ are reserved")
        with as_org(org), self.transaction():
            self._q("INSERT INTO members(org_id,user_id,role) VALUES(?,?,?) "
                    "ON CONFLICT(org_id,user_id) DO UPDATE SET role=excluded.role", (org, user_id, role))

    def memberships(self, user_id: str) -> dict[str, str]:
        with as_org(None), self.transaction():
            return dict(self._q("SELECT org_id,role FROM members WHERE user_id=?", (user_id,)).fetchall())

    def remove_member(self, org: str, user_id: str) -> None:
        with as_org(org), self.transaction():
            self._q("DELETE FROM members WHERE org_id=? AND user_id=?", (org, user_id))

    def all_members(self) -> list[dict]:
        with as_org(None), self.transaction():
            rows = self._q("SELECT org_id,user_id,role FROM members ORDER BY org_id,user_id").fetchall()
        return [dict(zip(("org", "user_id", "role"), r)) for r in rows]
