"""Tool authors implement schemas and a handler, then register one ToolDefinition."""
from __future__ import annotations

from pydantic import BaseModel

from .models import Permission, ToolCategory, ToolDefinition
from .registry import ToolRegistry


def register_tool(registry: ToolRegistry, *, name: str, version: str, category: ToolCategory,
                  description: str, input_model: type[BaseModel], output_model: type[BaseModel],
                  handler, permission: Permission = Permission.WORKSPACE_READ,
                  timeout_seconds: float = 20, idempotent: bool = True) -> ToolDefinition:
    """Registration extension point; adding a tool does not require executor edits."""
    definition = ToolDefinition(name=name, version=version, category=category, description=description,
                                input_model=input_model, output_model=output_model, handler=handler,
                                permission=permission, timeout_seconds=timeout_seconds, idempotent=idempotent)
    registry.register(definition)
    return definition
