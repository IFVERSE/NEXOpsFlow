"""Scan a public site and write reviewable fix files. Never changes the site."""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path

from . import public_scan


def write_proposal(url: str, root: Path) -> Path:
    _, host = public_scan.normalize_target(url)
    result = asyncio.run(asyncio.wait_for(public_scan.run_public_crawl(url), public_scan.SCAN_TIMEOUT_SECONDS))
    # A blocked or unreachable site must not produce an empty sitemap proposal.
    if not any(page["status"] == 200 for page in result["summary"]["pages"]):
        raise RuntimeError("No page loaded successfully, so no fixes were proposed.")
    target = root / host
    target.mkdir(parents=True, exist_ok=True)
    for name, (_, content) in result["files"].items():
        (target / name).write_text(content, encoding="utf-8")
    return target


if __name__ == "__main__":
    print(write_proposal(sys.argv[1], Path("seo-proposals")))
