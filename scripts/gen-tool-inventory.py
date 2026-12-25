"""Generate the inventory for the existing registered intelligence tools."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend" / "intelligence"))

from nexops.engine import Engine  # noqa: E402


def main() -> None:
    # Engine constructor registers the same tools used by the hosted service.
    engine = Engine(db=":memory:")
    tools = engine.tool_registry.catalog()
    rows = [
        "# Registered tool inventory (generated; do not edit by hand)",
        "",
        "Generated from `backend/intelligence/nexops/engine.py` and the shared ToolRegistry.",
        "Provider-backed tools may require credentials and can consume provider quotas; see [free-tier deployment](../docs/DEPLOYMENT.md).",
        "",
        "| Tool | Category | Version | Permission | Lifecycle |",
        "|---|---|---|---|---|",
    ]
    for tool in tools:
        rows.append(
            f"| `{tool['name']}` | {tool['category']} | {tool['version']} | "
            f"{tool['permission']} | {tool['lifecycle']} |"
        )
    target = ROOT / "backend" / "intelligence" / "TOOL_INVENTORY.md"
    target.write_text("\n".join(rows) + "\n", encoding="utf-8")
    print(f"wrote {target.relative_to(ROOT)} ({len(tools)} registered tools)")


if __name__ == "__main__":
    main()
