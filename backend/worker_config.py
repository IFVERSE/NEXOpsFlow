"""Fail-fast validation for the background worker's PostgreSQL connection URI.

Only structural properties are checked here. The password and complete URI are never
included in exceptions or log messages.
"""
from __future__ import annotations

import os
import re
from collections.abc import Mapping
from urllib.parse import parse_qs, urlsplit


class DatabaseConfigurationError(RuntimeError):
    """Safe, actionable configuration failure; never includes the configured URI."""


def database_url(env: Mapping[str, str] | None = None) -> str:
    """Return a validated PostgreSQL URI from the canonical or legacy environment key.

    NEXOPS_DATABASE_URL is preferred. DATABASE_URL remains supported for existing
    Render/local deployments while they migrate to the canonical variable.

    Some hosting dashboards or copied dotenv entries can accidentally store the
    assignment itself as the value (NEXOPS_DATABASE_URL=postgresql://...). Strip
    that one known wrapper before validating the URI passed to psycopg.
    """
    source = os.environ if env is None else env
    raw = source.get("NEXOPS_DATABASE_URL") or source.get("DATABASE_URL")
    if not raw or not raw.strip():
        raise DatabaseConfigurationError(
            "worker database is not configured; set NEXOPS_DATABASE_URL "
            "(preferred) or DATABASE_URL."
        )

    value = raw.strip()
    assignment = re.fullmatch(r"NEXOPS_DATABASE_URL\s*=\s*(.+)", value, flags=re.DOTALL)
    if assignment:
        value = assignment.group(1).strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1].strip()

    try:
        parsed = urlsplit(value)
        hostname = parsed.hostname
        # Accessing .port also validates malformed port values.
        _ = parsed.port
    except ValueError as exc:
        raise DatabaseConfigurationError(
            "worker database URI is malformed; use the PostgreSQL Session Pooler URI "
            "from Supabase and keep its value in a secret."
        ) from exc

    if parsed.scheme not in {"postgres", "postgresql"}:
        raise DatabaseConfigurationError(
            "worker database URI must use postgres:// or postgresql://."
        )

    if not hostname or not parsed.username or not parsed.path.strip("/"):
        raise DatabaseConfigurationError(
            "worker database URI must include a host, username and database name."
        )

    if not parsed.password:
        raise DatabaseConfigurationError(
            "worker database URI has no password. Update the NEXOPS_DATABASE_URL "
            "Render environment variable with the TLS-enabled Supabase PostgreSQL "
            "Session Pooler URI and the database password; do not use a Supabase API key."
        )

    sslmode = parse_qs(parsed.query).get("sslmode", [""])[0].lower()
    if sslmode not in {"require", "verify-ca", "verify-full"}:
        raise DatabaseConfigurationError(
            "worker database URI must enable TLS with sslmode=require "
            "(or verify-ca/verify-full)."
        )

    return value
