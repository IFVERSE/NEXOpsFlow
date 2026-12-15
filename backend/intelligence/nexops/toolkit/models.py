from __future__ import annotations

from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Callable, Literal

from pydantic import BaseModel


class ToolCategory(StrEnum):
    TECHNICAL_SEO = "technical_seo"
    AI_SEARCH = "ai_search_geo_aeo"
    GENERATORS = "seo_generators_structured_data"
    KEYWORD_SERP = "keyword_serp_intelligence"
    PROGRAMMATIC_SEO = "programmatic_seo"
    CONTENT = "content_editorial"
    PRODUCT_SEO = "product_led_seo"
    AUTHORITY = "backlink_authority"
    ANALYTICS = "search_growth_analytics"
    ENGINEERING = "seo_software_engineering"
    MONITORING = "website_monitoring_maintenance"
    STRATEGY = "strategic_growth"


class Permission(StrEnum):
    WORKSPACE_READ = "workspace_read"
    WORKSPACE_ADMIN = "workspace_admin"
    DRAFT_PROPOSAL = "draft_proposal"
    EXTERNAL_CONSENT = "external_consent"
    EXTERNAL_BILLABLE = "external_billable"
    APPROVED_WRITE = "approved_write"
    UNTRUSTED_CODE = "untrusted_code"


class ToolLifecycle(StrEnum):
    ACTIVE = "active"
    DEPRECATED = "deprecated"
    DISABLED = "disabled"
    INCOMING = "incoming_development"


@dataclass(frozen=True)
class ToolContext:
    actor_id: str
    organization_id: str
    role: str
    consent: bool = False
    approval_id: str | None = None
    approval_verified: bool = False
    trace_id: str = ""


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    version: str
    category: ToolCategory
    description: str
    input_model: type[BaseModel]
    output_model: type[BaseModel]
    handler: Callable[..., Any]
    permission: Permission = Permission.WORKSPACE_READ
    timeout_seconds: float = 20
    max_attempts: int = 1
    idempotent: bool = True
    lifecycle: ToolLifecycle = ToolLifecycle.ACTIVE
    retryable_exceptions: tuple[type[Exception], ...] = field(default_factory=tuple)

    @property
    def key(self) -> str:
        return f"{self.name}@{self.version}"


class ToolResult(BaseModel):
    execution_id: str
    tool: str
    status: str
    output: dict[str, Any] | None = None
    error_code: str | None = None
    cached: bool = False
    trace_id: str


class ToolExecutionRecord(BaseModel):
    id: str
    tool: str
    status: Literal["running", "succeeded", "failed"]
    actor_id: str
    organization_id: str
    trace_id: str
    started_at: float
    input_sha256: str
    attempt: int = 0
    output: dict[str, Any] | None = None
    finished_at: float | None = None
    error_code: str | None = None


class ToolWorkflowRecord(BaseModel):
    id: str
    workflow: str
    status: Literal["running", "waiting_approval", "succeeded", "failed"]
    actor_id: str
    trace_id: str
    started_at: float
    inputs: dict[str, Any]
    input_sha256: str
    waiting_for: str | None = None
    finished_at: float | None = None
    error_code: str | None = None


class ToolWorkflowStepRecord(BaseModel):
    id: str
    request_id: str
    run_id: str
    step: str
    tool: str | None
    status: Literal["running", "waiting_approval", "succeeded", "failed"]
    started_at: float | None = None
    finished_at: float | None = None
    execution_id: str | None = None
    output: dict[str, Any] | None = None
    approval_id: str | None = None
    approval_verified: bool = False
    proposal: dict[str, Any] | None = None
    proposal_sha256: str | None = None
    error_code: str | None = None
