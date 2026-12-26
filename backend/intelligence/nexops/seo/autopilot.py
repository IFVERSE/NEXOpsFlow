"""Safe text helpers shared by automated SEO report workflows."""
from __future__ import annotations

import re


def clean(value: object, limit: int = 500) -> str:
    """Flatten untrusted report text and neutralize mentions and Markdown."""
    text = " ".join(str(value or "").replace("\x00", "").split())[:limit]
    text = re.sub(r"(?<!\w)@([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))", lambda match: "@\u200b" + match.group(1), text)
    return re.sub(r"([\\`*_{}\[\]()#+.!|>])", r"\\\1", text)
