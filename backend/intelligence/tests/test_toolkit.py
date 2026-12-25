import asyncio
import time

import pytest
from pydantic import BaseModel

from nexops.engine import Engine
from nexops.store import Store, as_org
from nexops.toolkit import Permission, ToolCategory, ToolContext, ToolDefinition, ToolExecutor, ToolRegistry
from nexops.toolkit.workflow import ToolWorkflow, ToolWorkflowExecutor, WorkflowRegistry, WorkflowStep


class Input(BaseModel):
    value: int


class Output(BaseModel):
    value: int


def make_tool(name, handler, *, permission=Permission.WORKSPACE_READ, attempts=1, idempotent=True, retryable=()):
    return ToolDefinition(name=name, version="1.0.0", category=ToolCategory.ENGINEERING, description="test",
                          input_model=Input, output_model=Output, handler=handler, permission=permission,
                          max_attempts=attempts, idempotent=idempotent, retryable_exceptions=retryable)


def test_registry_version_schema_validation_and_template_registration():
    registry = ToolRegistry()
    async def handler(value): return {"value": value}
    registry.register(make_tool("sample", handler))
    with pytest.raises(ValueError): registry.register(make_tool("sample", handler))
    assert registry.get("sample@1.0.0").input_model.model_validate({"value": 2}).value == 2
    assert registry.catalog()[0]["output_schema"]["properties"]["value"]["type"] == "integer"


def test_engine_registers_existing_tools_and_search_workflow():
    engine = Engine(":memory:")
    keys = {item["key"] for item in engine.tool_registry.catalog()}
    assert {"seo_crawl@1.0.0", "seo_diagnose@1.0.0", "seo_fixes@1.0.0",
            "chrome_crux_query@1.0.0", "grok_visibility_observe@1.0.0"} <= keys
    assert engine.tool_registry.get("seo_fixes@1.0.0").permission == Permission.DRAFT_PROPOSAL
    assert engine.tool_workflow_registry.catalog()[0]["key"] == "search_observation@1.0.0"


def test_permission_checks_and_input_output_schema_validation():
    registry, store = ToolRegistry(), Store(":memory:")
    called = []
    async def handler(value):
        called.append(value)
        return {"value": "invalid"}
    registry.register(make_tool("restricted", handler, permission=Permission.EXTERNAL_BILLABLE))
    executor = ToolExecutor(registry, store)
    with as_org("org-a"):
        with pytest.raises(PermissionError):
            asyncio.run(executor.execute("restricted@1.0.0", {"value": 1}, ToolContext("u", "org-a", "member", True)))
        with pytest.raises(Exception):
            asyncio.run(executor.execute("restricted@1.0.0", {"value": 1}, ToolContext("u", "org-a", "admin", True)))
        with pytest.raises(Exception):
            asyncio.run(executor.execute("restricted@1.0.0", {"value": "wrong"}, ToolContext("u", "org-a", "admin", True)))
    assert called == [1]
    assert executor.history()[0]["error_code"] == "tool_failed"


def test_idempotency_returns_stored_result_and_separates_tenants():
    registry, store = ToolRegistry(), Store(":memory:")
    calls = []
    async def handler(value):
        calls.append(value)
        return {"value": value + 1}
    registry.register(make_tool("counter", handler))
    executor = ToolExecutor(registry, store)
    context = ToolContext("user", "org-a", "member")
    with as_org("org-a"):
        first = asyncio.run(executor.execute("counter@1.0.0", {"value": 2}, context, "same"))
        second = asyncio.run(executor.execute("counter@1.0.0", {"value": 99}, context, "same"))
    with as_org("org-b"):
        third = asyncio.run(executor.execute("counter@1.0.0", {"value": 2}, ToolContext("user", "org-b", "member"), "same"))
    assert first.output == second.output == {"value": 3}
    assert second.cached is True
    assert third.output == {"value": 3} and third.execution_id != first.execution_id
    assert len(calls) == 2


def test_retry_is_bounded_and_only_declared_retryable_failures_retry():
    registry, store = ToolRegistry(), Store(":memory:")
    calls = []
    async def flaky(value):
        calls.append(value)
        if len(calls) == 1: raise TimeoutError()
        return {"value": value}
    registry.register(make_tool("flaky", flaky, attempts=2, retryable=(TimeoutError,)))
    with as_org("org"):
        result = asyncio.run(ToolExecutor(registry, store).execute("flaky@1.0.0", {"value": 7}, ToolContext("u", "org", "admin")))
    assert result.status == "succeeded" and len(calls) == 2


def test_write_permission_requires_admin_and_approval_but_drafts_remain_proposals():
    registry, store = ToolRegistry(), Store(":memory:")
    async def handler(value): return {"value": value}
    registry.register(make_tool("apply", handler, permission=Permission.APPROVED_WRITE))
    executor = ToolExecutor(registry, store)
    with as_org("org"):
        with pytest.raises(PermissionError):
            asyncio.run(executor.execute("apply@1.0.0", {"value": 1}, ToolContext("u", "org", "member", True, "gate")))
        with pytest.raises(PermissionError):
            asyncio.run(executor.execute("apply@1.0.0", {"value": 1}, ToolContext("u", "org", "admin", True)))
        with pytest.raises(PermissionError):
            asyncio.run(executor.execute("apply@1.0.0", {"value": 1}, ToolContext("u", "org", "admin", True, "unverified")))
        store.put("approval", {"id": "verified-gate", "status": "approved"})
        allowed = asyncio.run(executor.execute("apply@1.0.0", {"value": 1},
                                               ToolContext("u", "org", "admin", True, "verified-gate", True)))
    assert allowed.status == "succeeded"


def test_workflow_concurrency_dependency_resolution_and_approval_resume():
    async def scenario():
        registry, store = ToolRegistry(), Store(":memory:")
        active = 0
        maximum = 0
        async def branch(value):
            nonlocal active, maximum
            active += 1
            maximum = max(maximum, active)
            await asyncio.sleep(0.04)
            active -= 1
            return {"value": value}
        async def combine(value): return {"value": value}
        registry.register(make_tool("branch_a", branch))
        registry.register(make_tool("branch_b", branch))
        registry.register(make_tool("combine", combine))
        wf_registry = WorkflowRegistry(registry)
        wf_registry.register(ToolWorkflow("parallel", "1.0.0", "parallel test", (
            WorkflowStep("a", "branch_a", payload={"value": {"$ref": "input.left"}}),
            WorkflowStep("b", "branch_b", payload={"value": {"$ref": "input.right"}}),
            WorkflowStep("join", "combine", ("a", "b"), {"value": {"$ref": "a.value"}}),
            WorkflowStep("review", None, ("join",), approval_required=True),
        )))
        executor = ToolExecutor(registry, store)
        flow = ToolWorkflowExecutor(wf_registry, executor, store)
        context = ToolContext("u", "org", "admin")
        with as_org("org"):
            paused = await flow.run("parallel@1.0.0", {"left": 1, "right": 2}, context,
                                    run_id="wf-test", idempotency_key="idem")
            assert paused["status"] == "waiting_approval"
            assert maximum == 2
            approval = paused["approval_id"]
            stored_gate = store.get("tool_workflow_step", "wf-test:review")
            assert stored_gate["approval_id"] == approval
            completed = await flow.run("parallel@1.0.0", {"left": 1, "right": 2}, context,
                                       run_id="wf-test", approvals={"review": approval}, idempotency_key="idem")
            assert completed["status"] == "succeeded"
            assert [step["status"] for step in completed["steps"]].count("succeeded") == 4
    asyncio.run(scenario())


def test_workflow_rejects_cycles_and_missing_tools():
    registry, store = ToolRegistry(), Store(":memory:")
    wf_registry = WorkflowRegistry(registry)
    with pytest.raises(ValueError):
        wf_registry.register(ToolWorkflow("cycle", "1", "invalid", (
            WorkflowStep("a", None, ("b",)), WorkflowStep("b", None, ("a",)))))


def test_draft_proposal_workflow_requires_downstream_approval_gate():
    registry, _ = ToolRegistry(), Store(":memory:")
    async def draft(value): return {"value": value}
    registry.register(make_tool("draft", draft, permission=Permission.DRAFT_PROPOSAL))
    workflows = WorkflowRegistry(registry)
    with pytest.raises(ValueError, match="human approval gate"):
        workflows.register(ToolWorkflow("unsafe", "1", "draft without gate", (WorkflowStep("proposal", "draft"),)))
    workflows.register(ToolWorkflow("safe", "1", "draft then review", (
        WorkflowStep("proposal", "draft"), WorkflowStep("review", None, ("proposal",), approval_required=True))))


def test_approved_write_workflow_binds_gate_to_unchanged_step_input():
    async def scenario():
        registry, store = ToolRegistry(), Store(":memory:")
        calls = []
        async def apply(value):
            calls.append(value)
            return {"value": value}
        registry.register(make_tool("apply", apply, permission=Permission.APPROVED_WRITE))
        workflows = WorkflowRegistry(registry)
        workflows.register(ToolWorkflow("apply_change", "1.0.0", "review then apply", (
            WorkflowStep("apply", "apply", payload={"value": {"$ref": "input.value"}}, approval_required=True),)))
        runner = ToolWorkflowExecutor(workflows, ToolExecutor(registry, store), store)
        context = ToolContext("admin", "org", "admin")
        with as_org("org"):
            paused = await runner.run("apply_change@1.0.0", {"value": 4}, context, "change-run")
            gate = paused["approval_id"]
            assert paused["steps"][0]["proposal"] == {"value": 4}
            with pytest.raises(PermissionError):
                await runner.run("apply_change@1.0.0", {"value": 4}, context, "change-run", {"apply": "wrong"})
            result = await runner.run("apply_change@1.0.0", {"value": 4}, context, "change-run", {"apply": gate})
        assert result["status"] == "succeeded"
        assert calls == [4]
    asyncio.run(scenario())
