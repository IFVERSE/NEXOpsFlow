import os
import re
import tomllib
from typing import Annotated, Literal
from urllib.parse import urlsplit

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


class Project(Model):
    name: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    production_url: str
    staging_url: str | None = None
    allowed_domains: list[str] = Field(min_length=1)

    def check(self, url, origin=False):
        p = urlsplit(url)
        if (not url.isascii() or re.search(r"[\s\\\x00-\x1f\x7f]", url)
                or p.scheme != "https" or p.netloc not in self.allowed_domains or p.fragment
                or (origin and (p.path not in ("", "/") or p.query))):
            raise ValueError("Expected an allowed HTTPS origin or route")

    @model_validator(mode="after")
    def validate_domains(self):
        label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
        for domain in self.allowed_domains:
            if (not re.fullmatch(rf"(?:{label}\.)+[a-z]{{2,63}}", domain)
                    or domain.endswith((".local", ".internal", ".localhost"))):
                raise ValueError("Expected an exact public DNS name")
        self.check(self.production_url, True)
        if self.staging_url is not None:
            self.check(self.staging_url, True)
        return self


class Audit(Model):
    technical: bool = True
    metadata: bool = True
    indexability: bool = True
    sitemap: bool = True
    structured_data: bool = True
    internal_links: bool = True
    performance: bool = False


Count = Annotated[int, Field(ge=0)]


class Thresholds(Model):
    critical_errors: Count = 0
    broken_internal_links: Count = 0
    missing_titles: Count = 0
    missing_descriptions: Count = 0


class Performance(Model):
    lcp_threshold_ms: int = Field(default=2500, gt=0)
    inp_threshold_ms: int = Field(default=200, gt=0)
    cls_threshold: float = Field(default=0.1, ge=0)


class SEO(Model):
    audit: Audit = Audit()
    thresholds: Thresholds = Thresholds()
    performance: Performance = Performance()
    max_pages: int = Field(default=250, ge=1, le=1000)


class Console(Model):
    enabled: bool = False
    lookback_days: int = Field(default=14, ge=1, le=365)


class Guard(Model):
    enabled: bool = True
    post_deploy_full_crawl: bool = True
    require_human_approval_for_publish: bool = True
    search_console: Console = Console()


Levels = Literal["critical", "error", "high", "warning", "medium", "low", "info"]


class CI(Model):
    policy: Literal["strict", "balanced", "advisory"] = "balanced"
    fail_on: list[Levels] = Field(default=["critical", "error"], min_length=1)
    generate_report: bool = True
    compare_baseline: bool = True


class Config(Model):
    project: Project
    seo: SEO = SEO()
    release_guard: Guard = Guard()
    ci: CI = CI()


class UniqueLoader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        result = super().construct_mapping(node, deep)
        if len(result) != len(node.value):
            raise ValueError("Duplicate YAML key")
        return result


def expand(value):
    if isinstance(value, dict):
        return {k: expand(v) for k, v in value.items()}
    if isinstance(value, list):
        return [expand(v) for v in value]
    if not isinstance(value, str):
        return value
    result = re.sub(r"\$\{([A-Za-z_][A-Za-z_0-9]*)\}", lambda m: os.environ[m[1]], value)
    if "$"+"{" in result or not result:
        raise ValueError("Missing variable")
    if result != value:
        if result in ("true", "false"):
            return result == "true"
        if re.fullmatch(r"[0-9]+", result):
            return int(result)
        if re.fullmatch(r"[0-9]+\.[0-9]+", result):
            return float(result)
    return result


def load(path, target=None, staging=None):
    text = path.read_text(encoding="utf-8-sig")
    if path.suffix == ".toml":
        raw = tomllib.loads(text)
    else:
        if any(isinstance(token, yaml.tokens.AliasToken) for token in yaml.scan(text)):
            raise ValueError("Aliases not supported")
        raw = yaml.load(text, Loader=UniqueLoader)
    cfg = Config.model_validate(expand(raw))
    if staging is not None:
        cfg.project.check(staging, True)
        cfg.project.staging_url = staging
    if target == "staging":
        if not cfg.project.staging_url:
            raise ValueError("Missing staging target")
        target = cfg.project.staging_url
    if target is not None:
        cfg.project.check(target, True)
        cfg.project.production_url = target
    if not any(cfg.seo.audit.model_dump().values()):
        raise ValueError("Empty audit scope")
    return cfg
