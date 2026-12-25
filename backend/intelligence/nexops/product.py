"""The single server-side default product record shared with the Next.js app."""
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlsplit

PRODUCT = json.loads(Path(__file__).with_name("default_product.json").read_text(encoding="utf-8"))
CANONICAL_URL = PRODUCT["canonical_url"]
CANONICAL_HOST = PRODUCT["canonical_host"]
PRODUCT_HOSTS = {CANONICAL_HOST, *PRODUCT["aliases"]}
NON_PRODUCTION_HOSTS = set(PRODUCT["non_production_hosts"])


def product_host(value: str) -> str | None:
    try:
        return (urlsplit(value).hostname or "").lower()
    except ValueError:
        return None
