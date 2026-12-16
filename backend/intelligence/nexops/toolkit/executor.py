from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
import uuid
from collections import Counter
from typing import Any

from pydantic import ValidationError

from ..store import Store, current_org, new_id
from .models import Permission, ToolContext, ToolExecutionRecord, ToolLifecycle, ToolResult
from .registry import ToolRegistry
from .sandbox import TrustedCallableAdapter

logger = logging.getLogger("nexops.tools")


class ExecutionDenied(PermissionError):
    pass


class ToolExecutor:
    def __init__(self, registry: ToolRegistry, store: Store, adapter=None):
        self.registry, self.store = registry, store
        self.adapter = adapter or TrustedCallableAdapter()
        self.metrics: Counter[str] = Counter()

    def _authorize(self, tool, context: ToolContext) -> None:
        if context.organization_id != current_org():
            raise ExecutionDenied("tool context organization does not match the active tenant")
        if tool.lifecycle == ToolLifecycle.DEPRECATED:
            self.metrics["blocked.lifecycle"] += 1
            raise ExecutionDenied("tool version is deprecated")
        if tool.permission == Permission.WORKSPACE_ADMIN and context.role != "admin":
            raise ExecutionDenied("workspace administrator permission required")
        if tool.permission == Permission.EXTERNAL_CONSENT and not context.consent:
            self.metrics["blocked.permission"] += 1
            raise ExecutionDenied("explicit consent is required for this external request")
        if tool.permission == Permission.EXTERNAL_BILLABLE and (context.role != "admin" or not context.consent):
            raise ExecutionDenied("admin role and explicit external-service consent required")
        if tool.permission == Permission.APPROVED_WRITE and (
                context.role != "admin" or not context.approval_id or not context.approval_verified):
            raise ExecutionDenied("approved write requires a server-verified administrator approval")
        if tool.permission == Permission.APPROVED_WRITE:
            legacy_approval = self.store.get("approval", context.approval_id)
            workflow_approval = any(record.get("approval_id") == context.approval_id and
                                    record.get("approval_verified") is True and
                                    record.get("status") in ("running", "succeeded")
                                    for record in self.store.list("tool_workflow_step"))
            if not ((legacy_approval and legacy_approval.get("status") == "approved") or workflow_approval):
                raise ExecutionDenied("approval token does not match a persisted approved review")
        if tool.permission == Permission.UNTRUSTED_CODE:
            raise ExecutionDenied("isolated untrusted-code sandbox is Incoming development")

    async def execute(self, key: str, payload: dict[str, Any], context: ToolContext,
                     idempotency_key: str | None = None) -> ToolResult:
        started = time.monotonic()
        trace = context.trace_id or uuid.uuid4().hex
        tool = self.registry.get(key)
        self._authorize(tool, context)
        try:
            validated = tool.input_model.model_validate(payload)
        except ValidationError:
            self.metrics["rejected.input"] += 1
            raise
        safe_payload = validated.model_dump(mode="json")
        idem_id = hashlib.sha256(f"{current_org()}:{context.actor_id}:{tool.key}:{idempotency_key}".encode()).hexdigest() if idempotency_key else None
        lock = f"tool-idempotency:{idem_id}" if idem_id else f"tool-run:{new_id('run')}"
        with self.store.transaction(lock):
            if idem_id:
                old = self.store.get("tool_idempotency", idem_id)
                if old:
                    if old["status"] == "succeeded":
                        self.metrics["idempotency.hit"] += 1
                        prior = self.store.get("tool_execution", old["execution_id"])
                        return ToolResult(execution_id=prior["id"], tool=tool.key, status="succeeded", output=prior["output"], cached=True, trace_id=trace)
                    if old["status"] == "running" or not tool.idempotent:
                        raise ExecutionDenied("idempotency key already has a running or non-repeatable failed execution")
            run_id = new_id("toolrun")
            now = time.time()
            run = {"id": run_id, "tool": tool.key, "status": "running", "actor_id": context.actor_id,
                   "organization_id": context.organization_id, "trace_id": trace, "started_at": now,
                   "input_sha256": hashlib.sha256(json.dumps(safe_payload, sort_keys=True).encode()).hexdigest(),
                   "attempt": 0}
            self.store.put("tool_execution", ToolExecutionRecord.model_validate(run).model_dump(mode="json", exclude_none=True))
            if idem_id:
                self.store.put("tool_idempotency", {"id": idem_id, "execution_id": run_id, "status": "running"})
        attempts = tool.max_attempts if tool.idempotent else 1
        try:
            for attempt in range(1, attempts + 1):
                run["attempt"] = attempt
                self.store.put("tool_execution", ToolExecutionRecord.model_validate(run).model_dump(mode="json", exclude_none=True))
                try:
                    raw = await self.adapter.invoke(tool.handler, safe_payload, tool.timeout_seconds)
                    output = tool.output_model.model_validate(raw).model_dump(mode="json")
                    break
                except Exception as exc:
                    retryable = bool(tool.retryable_exceptions and isinstance(exc, tool.retryable_exceptions))
                    if attempt >= attempts or not retryable:
                        raise
                    await asyncio.sleep(min(0.15 * (2 ** (attempt - 1)), 0.6))
            run.update(status="succeeded", finished_at=time.time(), output=output)
            self.store.put("tool_execution", ToolExecutionRecord.model_validate(run).model_dump(mode="json", exclude_none=True))
            if idem_id:
                self.store.put("tool_idempotency", {"id": idem_id, "execution_id": run_id, "status": "succeeded"})
            self.store.log(None, context.actor_id, "tool.execution.succeeded", execution_id=run_id, tool=tool.key, trace_id=trace)
            self.metrics[f"success.{tool.key}"] += 1
            return ToolResult(execution_id=run_id, tool=tool.key, status="succeeded", output=output, trace_id=trace)
        except Exception as exc:
            # Error text and payload are deliberately omitted: providers may echo prompts or secrets.
            code = "timeout" if isinstance(exc, TimeoutError) else "tool_failed"
            run.update(status="failed", error_code=code, finished_at=time.time())
            self.store.put("tool_execution", ToolExecutionRecord.model_validate(run).model_dump(mode="json", exclude_none=True))
            if idem_id:
                self.store.put("tool_idempotency", {"id": idem_id, "execution_id": run_id, "status": "failed"})
            self.store.log(None, context.actor_id, "tool.execution.failed", execution_id=run_id, tool=tool.key, error_code=code, trace_id=trace)
            self.metrics[f"failed.{code}"] += 1
            logger.warning("tool_execution_failed", extra={"tool": tool.key, "execution_id": run_id, "trace_id": trace, "error_code": code})
            raise
        finally:
            elapsed = time.monotonic() - started
            self.metrics["duration_ms.total"] += int(elapsed * 1000)

    def history(self, limit: int = 50) -> list[dict]:
        rows = sorted(self.store.list("tool_execution"), key=lambda x: x.get("started_at", 0), reverse=True)
        return [{k: row.get(k) for k in ("id", "tool", "status", "actor_id", "trace_id", "started_at", "finished_at", "attempt", "error_code", "output")}
                for row in rows[:max(1, min(limit, 100))]]
