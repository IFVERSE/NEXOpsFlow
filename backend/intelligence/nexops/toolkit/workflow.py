"""Dependency-aware tool workflows with persisted steps and explicit approval gates."""
from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any

from .executor import ExecutionDenied, ToolExecutor
from .models import ToolContext, ToolWorkflowRecord, ToolWorkflowStepRecord
from .registry import ToolRegistry
from ..store import Store, digest, new_id


@dataclass(frozen=True)
class WorkflowStep:
    key: str
    tool: str | None
    depends_on: tuple[str, ...] = ()
    payload: dict[str, Any] | None = None
    approval_required: bool = False


@dataclass(frozen=True)
class ToolWorkflow:
    name: str
    version: str
    description: str
    steps: tuple[WorkflowStep, ...]

    @property
    def key(self) -> str:
        return f"{self.name}@{self.version}"


class WorkflowRegistry:
    def __init__(self, tools: ToolRegistry):
        self.tools = tools
        self._workflows: dict[str, ToolWorkflow] = {}

    def register(self, workflow: ToolWorkflow) -> None:
        if workflow.key in self._workflows:
            raise ValueError(f"workflow version already registered: {workflow.key}")
        keys = [step.key for step in workflow.steps]
        if not keys or len(keys) != len(set(keys)):
            raise ValueError("workflow requires uniquely named steps")
        available = set()
        steps = {step.key: step for step in workflow.steps}
        for step in workflow.steps:
            if step.key in step.depends_on or set(step.depends_on) - set(keys):
                raise ValueError(f"invalid dependencies for workflow step {step.key}")
            if step.tool:
                self.tools.get(step.tool)
            available.add(step.key)
        visiting: set[str] = set()
        visited: set[str] = set()

        def visit(key: str):
            if key in visiting:
                raise ValueError("workflow dependency cycle")
            if key in visited:
                return
            visiting.add(key)
            for dependency in steps[key].depends_on:
                visit(dependency)
            visiting.remove(key)
            visited.add(key)

        for key in keys:
            visit(key)
        for step in workflow.steps:
            if not step.tool or self.tools.get(step.tool).permission.value != "draft_proposal":
                continue
            gated = [candidate for candidate in workflow.steps if candidate.approval_required]
            if not any(step.key in candidate.depends_on or step.key in all_dependencies(candidate, steps)
                       for candidate in gated):
                raise ValueError(f"draft-producing step {step.key} must lead to a human approval gate")
        self._workflows[workflow.key] = workflow

    def get(self, key: str) -> ToolWorkflow:
        if key not in self._workflows:
            raise KeyError(key)
        return self._workflows[key]

    def catalog(self) -> list[dict]:
        return [{"key": w.key, "name": w.name, "version": w.version, "description": w.description,
                 "steps": [{"key": s.key, "tool": s.tool, "depends_on": list(s.depends_on),
                            "approval_required": s.approval_required} for s in w.steps]}
                for w in self._workflows.values()]


class ToolWorkflowExecutor:
    def __init__(self, registry: WorkflowRegistry, executor: ToolExecutor, store: Store):
        self.registry, self.executor, self.store = registry, executor, store

    def _put_run(self, run: dict) -> None:
        self.store.put("tool_workflow", ToolWorkflowRecord.model_validate(run).model_dump(mode="json", exclude_none=True))

    def _put_step(self, step: dict) -> None:
        self.store.put("tool_workflow_step", ToolWorkflowStepRecord.model_validate(step).model_dump(mode="json", exclude_none=True))

    @staticmethod
    def _resolve(value: Any, inputs: dict, outputs: dict) -> Any:
        if isinstance(value, dict) and set(value) == {"$ref"}:
            ref = value["$ref"].split(".")
            if len(ref) < 2:
                raise ValueError("invalid workflow output reference")
            root = inputs if ref[0] == "input" else outputs.get(ref[0])
            if root is None:
                raise ValueError("workflow reference is not available")
            for key in ref[1:]:
                if not isinstance(root, dict) or key not in root:
                    raise ValueError("workflow reference does not match an available output")
                root = root[key]
            return root
        if isinstance(value, dict):
            return {key: ToolWorkflowExecutor._resolve(item, inputs, outputs) for key, item in value.items()}
        if isinstance(value, list):
            return [ToolWorkflowExecutor._resolve(item, inputs, outputs) for item in value]
        return value

    async def run(self, workflow_key: str, inputs: dict, context: ToolContext,
                  run_id: str | None = None, approvals: dict[str, str] | None = None,
                  idempotency_key: str | None = None) -> dict:
        workflow = self.registry.get(workflow_key)
        run_id = run_id or new_id("wf")
        approvals = approvals or {}
        run = self.store.get("tool_workflow", run_id)
        if run is None:
            run = {"id": run_id, "workflow": workflow.key, "status": "running", "actor_id": context.actor_id,
                   "trace_id": context.trace_id or new_id("trace"), "started_at": time.time(), "inputs": inputs,
                   "input_sha256": digest(inputs)}
            self._put_run(run)
        elif run.get("workflow") != workflow.key or run.get("actor_id") != context.actor_id:
            raise ExecutionDenied("workflow run is unavailable")
        elif run.get("input_sha256") != digest(run.get("inputs", {})) or run.get("input_sha256") != digest(inputs):
            raise ExecutionDenied("workflow run inputs are immutable")
        steps = {step.key: step for step in workflow.steps}
        persisted = {item["step"]: item for item in self.store.list("tool_workflow_step", run_id)}
        outputs = {key: item["output"] for key, item in persisted.items() if item.get("status") == "succeeded"}
        done = set(outputs)
        pending = set(steps) - done
        try:
            while pending:
                ready = [steps[key] for key in workflow_order(workflow.steps) if key in pending and set(steps[key].depends_on) <= done]
                if not ready:
                    raise ValueError("workflow has unresolved dependencies")
                unapproved_gate = None
                executable = []
                for step in ready:
                    if not step.approval_required:
                        executable.append(step)
                        continue
                    prior = persisted.get(step.key, {})
                    prior_gate = prior.get("approval_id")
                    proposal = self._resolve(step.payload or {}, inputs, outputs) if step.tool else {}
                    proposal_hash = digest({"tool": step.tool, "payload": proposal})
                    if step.key in approvals and approvals[step.key] != prior_gate:
                        raise ExecutionDenied("workflow approval token is invalid")
                    if step.approval_required and (step.key not in approvals or approvals[step.key] != prior_gate):
                        unapproved_gate = step
                        continue
                    if step.approval_required and context.role != "admin":
                        raise ExecutionDenied("human workflow approval requires workspace administrator role")
                    if prior.get("proposal_sha256") != proposal_hash or prior.get("tool") != step.tool:
                        raise ExecutionDenied("approved step changed after review")
                    executable.append(step)
                if not executable and unapproved_gate:
                    step = unapproved_gate
                    prior = persisted.get(step.key, {})
                    gate_id = prior.get("approval_id") or new_id("gate")
                    proposal = self._resolve(step.payload or {}, inputs, outputs) if step.tool else {}
                    proposal_hash = digest({"tool": step.tool, "payload": proposal})
                    gate = {"id": f"{run_id}:{step.key}", "request_id": run_id, "run_id": run_id,
                            "step": step.key, "tool": step.tool, "approval_id": gate_id,
                            "status": "waiting_approval", "updated_at": time.time(),
                            "proposal": proposal if step.tool else None, "proposal_sha256": proposal_hash}
                    self._put_step(gate)
                    run.update(status="waiting_approval", waiting_for=step.key, updated_at=time.time())
                    self._put_run(run)
                    self.store.log(run_id, context.actor_id, "tool.workflow.waiting_approval", step=step.key, tool=step.tool)
                    return {"id": run_id, "workflow": workflow.key, "status": run["status"], "waiting_for": step.key,
                            "approval_id": gate_id, "steps": self.history(run_id)}
                async def execute_step(step: WorkflowStep):
                    payload = self._resolve(step.payload or {}, inputs, outputs)
                    prior_key = f"{idempotency_key}:{run_id}:{step.key}" if idempotency_key else None
                    gate = persisted.get(step.key, {}).get("approval_id") if step.approval_required else None
                    if step.tool is None:
                        output = {"reviewed": True, "approved_at": time.time()}
                        self._put_step({"id": f"{run_id}:{step.key}", "request_id": run_id,
                                        "run_id": run_id, "step": step.key, "tool": None, "status": "succeeded",
                                        "output": output, "finished_at": time.time(), "approval_id": gate,
                                        "approval_verified": step.key in approvals,
                                        "proposal_sha256": digest({"tool": None, "payload": {}})})
                        return step.key, output, None
                    step_context = ToolContext(actor_id=context.actor_id, organization_id=context.organization_id,
                                               role=context.role, consent=context.consent,
                                               approval_id=gate if step.approval_required and step.key in approvals else context.approval_id,
                                               approval_verified=step.approval_required and step.key in approvals,
                                               trace_id=run["trace_id"])
                    self._put_step({"id": f"{run_id}:{step.key}", "request_id": run_id,
                                    "run_id": run_id, "step": step.key, "tool": step.tool, "status": "running",
                                    "started_at": time.time(), "approval_id": gate,
                                    "approval_verified": step.key in approvals,
                                    "proposal": payload if step.approval_required else None,
                                    "proposal_sha256": digest({"tool": step.tool, "payload": payload}) if step.approval_required else None})
                    try:
                        result = await self.executor.execute(step.tool, payload, step_context, prior_key)
                        record = {"id": f"{run_id}:{step.key}", "request_id": run_id, "run_id": run_id,
                                  "step": step.key, "tool": step.tool, "status": "succeeded", "execution_id": result.execution_id,
                                  "output": result.output, "finished_at": time.time(), "approval_id": gate,
                                  "approval_verified": bool(step.approval_required and step.key in approvals)}
                        self._put_step(record)
                        return step.key, result.output, None
                    except Exception as error:
                        code = "permission_denied" if isinstance(error, PermissionError) else "tool_failed"
                        self._put_step({"id": f"{run_id}:{step.key}", "request_id": run_id,
                                        "run_id": run_id, "step": step.key, "tool": step.tool, "status": "failed",
                                        "error_code": code, "finished_at": time.time(), "approval_id": gate})
                        return step.key, None, error
                results = await asyncio.gather(*(execute_step(step) for step in executable))
                failures = [error for _, _, error in results if error]
                for key, output, error in results:
                    pending.remove(key)
                    if error is None:
                        outputs[key] = output
                        done.add(key)
                if failures:
                    raise failures[0]
            run.update(status="succeeded", finished_at=time.time(), updated_at=time.time())
            self._put_run(run)
            self.store.log(run_id, context.actor_id, "tool.workflow.succeeded", workflow=workflow.key)
            return {"id": run_id, "workflow": workflow.key, "status": "succeeded", "steps": self.history(run_id)}
        except Exception:
            run.update(status="failed", finished_at=time.time(), error_code="workflow_step_failed")
            self._put_run(run)
            self.store.log(run_id, context.actor_id, "tool.workflow.failed", workflow=workflow.key)
            raise

    def history(self, run_id: str) -> list[dict]:
        return [{key: item.get(key) for key in ("step", "tool", "status", "execution_id", "started_at", "finished_at", "error_code", "output", "approval_id", "proposal", "proposal_sha256")}
                for item in self.store.list("tool_workflow_step", run_id)]


def workflow_order(steps: tuple[WorkflowStep, ...]) -> list[str]:
    return [step.key for step in steps]


def all_dependencies(step: WorkflowStep, steps: dict[str, WorkflowStep]) -> set[str]:
    result: set[str] = set()
    for key in step.depends_on:
        result.add(key)
        result.update(all_dependencies(steps[key], steps))
    return result
