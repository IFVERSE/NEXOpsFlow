from __future__ import annotations

from .models import ToolDefinition, ToolLifecycle


class ToolRegistry:
    """In-process registry. Entries must be registered by application code, never user input."""
    def __init__(self):
        self._tools: dict[str, ToolDefinition] = {}

    def register(self, tool: ToolDefinition) -> None:
        if tool.key in self._tools:
            raise ValueError(f"tool version already registered: {tool.key}")
        if tool.timeout_seconds <= 0 or not 1 <= tool.max_attempts <= 3:
            raise ValueError("tool timeout or retry limit is invalid")
        if tool.max_attempts > 1 and not tool.idempotent:
            raise ValueError("only idempotent tools may be retried")
        self._tools[tool.key] = tool

    def get(self, key: str) -> ToolDefinition:
        tool = self._tools.get(key)
        if tool is None and "@" not in key:
            matches = [candidate for candidate in self._tools.values() if candidate.name == key]
            tool = matches[0] if len(matches) == 1 else None
        if tool is None or tool.lifecycle in (ToolLifecycle.DISABLED, ToolLifecycle.INCOMING):
            raise KeyError(key)
        return tool

    def catalog(self) -> list[dict]:
        return [{"name": t.name, "version": t.version, "key": t.key, "category": t.category.value,
                 "description": t.description, "permission": t.permission.value,
                 "lifecycle": t.lifecycle.value, "input_schema": t.input_model.model_json_schema(),
                 "output_schema": t.output_model.model_json_schema()}
                for t in sorted(self._tools.values(), key=lambda x: (x.category.value, x.name, x.version))]
