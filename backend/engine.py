"""Tool and workflow primitives for trusted, in-process operations."""
from dataclasses import dataclass
import logging
from typing import Callable


@dataclass(frozen=True)
class Tool:
    id: str
    title: str
    input_field: str
    output_field: str
    run: Callable[[str], str]


class Registry:
    def __init__(self, tools: tuple[Tool, ...]):
        self._tools = {tool.id: tool for tool in tools}
        if len(self._tools) != len(tools):
            raise ValueError("Duplicate tool ID")

    def get(self, tool_id: str) -> Tool:
        return self._tools[tool_id]

    def catalog(self) -> list[dict]:
        return [{"id": tool.id, "title": tool.title} for tool in self._tools.values()]


class Executor:
    def __init__(self, registry: Registry):
        self.registry = registry

    def execute(self, tool_id: str, values: dict[str, str]) -> tuple[str, str]:
        tool = self.registry.get(tool_id)
        value = values.get(tool.input_field)
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Missing tool input")
        result = tool.run(value)
        if not isinstance(result, str) or not result.strip():
            raise ValueError("Invalid tool output")
        return tool.output_field, result


class WorkflowEngine:
    def __init__(self, executor: Executor):
        self.executor = executor

    def run(self, steps: tuple[str, ...], inputs: dict[str, str]) -> tuple[list[dict], dict]:
        values = inputs.copy()
        results = [{"toolId": tool_id, "status": "pending"} for tool_id in steps]
        for index, step in enumerate(results):
            try:
                field, output = self.executor.execute(step["toolId"], values)
            except Exception:
                logging.exception("Tool failed: %s", step["toolId"])
                step["status"] = "failed"
                for remaining in results[index + 1:]:
                    remaining["status"] = "skipped"
                return results, {}
            values[field] = output
            step["status"] = "succeeded"
        return results, values


def normalize_request(description: str) -> str:
    return "\n".join(line.strip() for line in description.splitlines() if line.strip())


def format_brief(description: str) -> str:
    return f"Request brief\n\nSubmitted scope\n{description}"


registry = Registry((
    Tool("normalize-request@1", "Normalize request text", "description", "normalized", normalize_request),
    Tool("format-brief@1", "Format request brief", "normalized", "brief", format_brief),
))
engine = WorkflowEngine(Executor(registry))
BRIEF_WORKFLOW = ("normalize-request@1", "format-brief@1")
