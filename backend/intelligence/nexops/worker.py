"""Queue worker. Run as many as you like:  python -m nexops worker"""
from __future__ import annotations
import asyncio, logging, os, socket
from .store import LEASE, as_org, new_id

log = logging.getLogger("nexops.worker")

async def run_one(engine, worker: str, lease: float = 60, *, org_id: str | None = None,
                  request_id: str | None = None) -> bool:
    """Process one eligible job; optional scope prevents a test runner taking unrelated work."""
    if (org_id is None) != (request_id is None):
        raise ValueError("org_id and request_id must be supplied together")
    job = engine.store.claim(worker, lease, org_id=org_id, request_id=request_id)
    if not job:
        return False
    org, rid = job
    with as_org(org):
        token = LEASE.set((org, rid, worker))
        try:
            lease_row = engine.store.get_job(org, rid)
            if not lease_row or lease_row["state"] != "leased" or lease_row["worker"] != worker:
                raise RuntimeError("worker lost its lease before processing began")
            engine.store.log(rid, worker, "job.claimed", worker=worker,
                             lease_until=lease_row["lease_until"], lease_seconds=lease)
            engine.orch.reset_stale(rid)             # we hold the lease, so 'running' means a dead worker
            run = asyncio.create_task(engine.orch.run(rid))
            while not run.done():
                await asyncio.wait([run], timeout=lease / 4)
                if not run.done() and not engine.store.heartbeat(org, rid, worker, lease):
                    run.cancel()
                    break
            result = await run
            engine.store.log(rid, worker, "job.finished", worker=worker, request_status=result)
            engine.store.finish(org, rid, worker)
        except asyncio.CancelledError:
            log.warning("lost or cancelled job %s", rid)
            if asyncio.current_task().cancelling():
                raise
        except Exception as exc:
            try:
                engine.store.log(rid, worker, "job.processing_error",
                                 error_type=type(exc).__name__)
            except Exception:
                log.exception("could not persist processing error for job %s", rid)
            log.exception("job %s failed; it will be retried when the lease expires", rid)
        finally:
            LEASE.reset(token)
    return True

async def serve(engine, concurrency: int = 4, poll: float = 0.5) -> None:
    base = f"{socket.gethostname()}:{os.getpid()}"
    async def loop():
        worker = f"{base}:{new_id('w')}"
        while True:
            try:
                busy = await run_one(engine, worker)
            except Exception:
                log.exception("queue unavailable")
                busy = False
            if not busy:
                await asyncio.sleep(poll)
    await asyncio.gather(*(loop() for _ in range(concurrency)))
