"""Hosted entrypoint. Independent queue loops with persisted health and bounded leases."""
import asyncio
import logging
import os
import re
import socket
import threading
import time
from uuid import uuid4

from dotenv import load_dotenv

# In local development, load the repository-root .env before importing modules
# that initialize database or model clients. Shell/hosted variables take priority.
load_dotenv()

import psycopg
from psycopg.types.json import Jsonb

import seo_worker
from website_ownership import owned_crawl, verified_host
from engine import BRIEF_WORKFLOW, engine
from intelligence.nexops import worker
from intelligence.nexops.engine import Engine
from intelligence.nexops.llm import LLM


_runtime = {}


def _safe_error(exc):
    """Keep connection diagnostics useful without copying connection secrets to logs."""
    message = str(exc)
    message = re.sub(r"(?i)(postgres(?:ql)?://)[^\s@]+@", r"\1[redacted]@", message)
    message = re.sub(r"(?i)(password\s*[=:]\s*)[^\s,;]+", r"\1[redacted]", message)
    message = " ".join(message.split())[:240]
    state = getattr(exc, "sqlstate", None)
    return {"kind": type(exc).__name__, "sqlstate": state, "message": message}


def _set_runtime(name, state, *, error=None, heartbeat=False, busy=None):
    now = time.time()
    row = _runtime.setdefault(name, {"state": "starting", "last_poll_at": None,
                                     "last_heartbeat_at": None, "last_error": None})
    row["state"] = state
    if busy is not None:
        row["busy"] = busy
    if heartbeat:
        row["last_heartbeat_at"] = now
    if error is not None:
        row["last_error"] = error
    elif state in ("active", "idle", "busy"):
        row["last_error"] = None
        row["last_poll_at"] = now


def worker_status():
    """Return safe process-local worker health for the public liveness route."""
    return {name: dict(row) for name, row in sorted(_runtime.items())}


def heartbeat_once(name, url=None):
    """Persist a worker heartbeat on its own short-lived database connection."""
    with psycopg.connect(url or database_url(), autocommit=True) as heartbeat_db:
        heartbeat_db.execute("insert into nexops.worker_health(name) values(%s) "
                             "on conflict(name) do update set last_seen=now()", (name,))
    _set_runtime(name, worker_status().get(name, {}).get("state", "active"), heartbeat=True)


def _heartbeat_thread(name, url, stop, interval=20):
    """Keep health fresh even while a worker is awaiting a long-running job."""
    while not stop.is_set():
        try:
            heartbeat_once(name, url)
        except Exception as exc:
            logging.warning("%s heartbeat unavailable (%s)", name, type(exc).__name__)
        stop.wait(interval)


def database_url():
    """Accept the legacy and current Render/GitHub secret names."""
    value = os.getenv("DATABASE_URL") or os.getenv("NEXOPS_DATABASE_URL")
    if not value:
        raise RuntimeError("worker database is not configured")
    return value


async def brief_result(title, description, model):
    steps, output = engine.run(BRIEF_WORKFLOW, {"description": description})
    brief = output.get("brief")
    if brief and title.strip().lower().startswith("ai:"):
        suggestion = await model.complete(
            "Suggest a concise work plan, acceptance criteria and open questions. "
            "Do not claim to have performed any work.", {"scope": output["normalized"]})
        steps.append({"toolId": "model-plan@1", "provider": model.display_name,
                      "status": "succeeded" if suggestion else "skipped"})
        if suggestion:
            brief += f"\n\n{model.display_name} suggestion for review\n" + suggestion
        else:
            brief += "\n\nAI planning unavailable. Only the submitted scope was formatted."
    return steps, brief


async def run_brief(db, tenant, model):
    row = db.execute("select * from nexops.claim_brief(%s)", (tenant,)).fetchone()
    if not row:
        return False
    run, token, title, description = row
    steps, brief = await brief_result(title, description, model)
    saved = db.execute("select nexops.finish_brief(%s,%s,%s,%s)",
                       (run, token, brief, Jsonb(steps))).fetchone()[0]
    logging.info("Brief completed, claim accepted=%s", saved)
    return True


async def supervise(name, delay):
    retry_delay = 5
    _set_runtime(name, "starting")
    while True:
        try:
            url = database_url()
            with psycopg.connect(url, autocommit=True) as db:
                _set_runtime(name, "active")
                stop_heartbeat = threading.Event()
                heartbeat = threading.Thread(target=_heartbeat_thread,
                    args=(name, url, stop_heartbeat), name=f"{name}-heartbeat", daemon=True)
                heartbeat.start()
                advanced = Engine(url, tools={"crawl": owned_crawl}) if name == "intelligence" else None
                model = LLM()
                identity = f"{socket.gethostname()}-{uuid4()}"
                try:
                    while True:
                        if advanced:
                            busy = await worker.run_one(advanced, identity)
                        elif name == "seo":
                            busy = await asyncio.to_thread(seo_worker.poll)
                        else:
                            busy = await run_brief(db, os.environ["EXAMTICE_ORG_ID"], model)
                        retry_delay = 5
                        _set_runtime(name, "busy" if busy else "idle", busy=busy)
                        await asyncio.sleep(0 if busy else delay)
                finally:
                    stop_heartbeat.set()
                    heartbeat.join(timeout=2)
                    if advanced:
                        advanced.store.db.close()
        except asyncio.CancelledError:
            _set_runtime(name, "stopping")
            raise
        except Exception as exc:
            error = _safe_error(exc)
            _set_runtime(name, "degraded", error=error)
            logging.error("%s queue unavailable (%s, sqlstate=%s): %s", name, error["kind"],
                          error["sqlstate"], error["message"])
            await asyncio.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, 60)


async def preflight():
    import seo_checks
    while True:
        try:
            from urllib.parse import urlsplit
            space = os.getenv("SEO_REVIEW_WORKSPACE_ID")
            if space:
                await verified_host(space, domain=urlsplit(seo_checks.ROOT).hostname)
                await asyncio.to_thread(seo_checks.run, seo_worker.database, space)
        except Exception as exc:
            logging.error("Examtice check failed (%s)", type(exc).__name__)
        await asyncio.sleep(120)


async def run_once():
    """Process at most one lease-protected item from each configured queue."""
    url = database_url()
    identity = f"{socket.gethostname()}-{uuid4()}"
    with psycopg.connect(url, autocommit=True) as db:
        advanced = Engine(url, tools={"crawl": owned_crawl})
        try:
            if await worker.run_one(advanced, identity):
                logging.info("intelligence queue processed one claimed job")
            else:
                logging.info("intelligence queue idle")
            db.execute("insert into nexops.worker_health(name) values(%s) "
                       "on conflict(name) do update set last_seen=now()", ("intelligence",))
        finally:
            advanced.store.db.close()

        tenant = os.getenv("EXAMTICE_ORG_ID")
        if tenant and os.getenv("SUPABASE_URL") and os.getenv("SUPABASE_SERVICE_ROLE_KEY"):
            if await asyncio.to_thread(seo_worker.poll):
                logging.info("SEO queue processed one claimed job")
            else:
                logging.info("SEO queue idle")
            db.execute("insert into nexops.worker_health(name) values(%s) "
                       "on conflict(name) do update set last_seen=now()", ("seo",))
            if await run_brief(db, tenant, LLM()):
                logging.info("brief queue processed one claimed job")
            else:
                logging.info("brief queue idle")
            db.execute("insert into nexops.worker_health(name) values(%s) "
                       "on conflict(name) do update set last_seen=now()", ("brief",))
        elif tenant:
            logging.warning("SEO and brief queues skipped: Supabase worker credentials are not configured")


async def main():
    logging.basicConfig(level=logging.INFO)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    if os.getenv("NEXOPS_RUN_ONCE") == "1":
        await run_once()
        return
    loops = [supervise("intelligence", 8)]
    if os.getenv("EXAMTICE_ORG_ID"):
        loops.extend([supervise("seo", 10), supervise("brief", 5)])
    if os.getenv("SEO_REVIEW_WORKSPACE_ID"):
        loops.append(preflight())
    await asyncio.gather(*loops)


if __name__ == "__main__":
    asyncio.run(main())
