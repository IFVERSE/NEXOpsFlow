"""Queue worker. Run as many as you like:  python -m nexops worker"""
from __future__ import annotations
import asyncio, logging, os, socket
from .store import LEASE, as_org, new_id

log = logging.getLogger("nexops.worker")

async def run_one(engine, worker: str, lease: float = 60) -> bool:
    job = engine.store.claim(worker, lease)
    if not job:
        return False
    org, rid = job
    with as_org(org):
        token = LEASE.set((org, rid, worker))
        try:
            engine.orch.reset_stale(rid)             # we hold the lease, so 'running' means a dead worker
            run = asyncio.create_task(engine.orch.run(rid))
            while not run.done():
                await asyncio.wait([run], timeout=lease / 4)
                if not run.done() and not engine.store.heartbeat(org, rid, worker, lease):
                    run.cancel()
                    break
            await run
            engine.store.finish(org, rid, worker)
        except asyncio.CancelledError:
            log.warning("lost or cancelled job %s", rid)
            if asyncio.current_task().cancelling():
                raise
        except Exception:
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
