from __future__ import annotations

from typing import Protocol


class SandboxAdapter(Protocol):
    async def invoke(self, handler, payload: dict, timeout: float): ...


class TrustedCallableAdapter:
    """Runs only application-registered code in-process; this is not an OS isolation boundary."""
    async def invoke(self, handler, payload: dict, timeout: float):
        import asyncio
        import inspect
        result = await asyncio.wait_for(handler(**payload), timeout) if inspect.iscoroutinefunction(handler) else await asyncio.wait_for(asyncio.to_thread(handler, **payload), timeout)
        if inspect.isawaitable(result):
            return await asyncio.wait_for(result, timeout)
        return result


class UntrustedCodeAdapter:
    async def invoke(self, handler, payload: dict, timeout: float):
        raise RuntimeError("isolated untrusted-code sandbox is Incoming development")
