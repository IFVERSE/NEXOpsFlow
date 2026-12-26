"""Turn one public scan into a short, ordered list of fixes for a GitHub comment."""
import asyncio, os, re
from urllib.parse import urlsplit
from . import public_scan
from .autopilot import clean
ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3}

def extract_url(value: str) -> str:
    text = (value or "").strip()
    candidates = re.findall(r"https?://[^\s)>]+", text)
    if not candidates and text:
        candidates = [text.splitlines()[-1].strip()]
    for candidate in candidates:
        candidate = candidate.rstrip(".,;]")
        parsed = urlsplit(candidate)
        if parsed.scheme in ("http", "https") and parsed.hostname and not parsed.username and not parsed.password:
            return candidate
    raise ValueError("No valid public website URL was found. Enter https://example.com.")

def report(summary: dict) -> str:
    groups = {}
    for item in summary.get("findings", []):
        groups.setdefault((ORDER.get(item.get("severity"), 4), item.get("title", "Finding"),
                           item.get("fix", "Review this finding.")), []).append(item.get("evidence", ""))
    lines = [f"## Checked {summary.get('pages_scanned', 0)} pages on {clean(summary.get('origin', 'unknown site'))}", ""]
    if not any(p.get("status") == 200 for p in summary.get("pages", [])):
        lines.append("No page loaded successfully, so the site could not be assessed.")
    elif not groups:
        lines.append("These checks found no problems. This does not assess content quality or rankings.")
    for number, ((_, title, fix), evidence) in enumerate(sorted(groups.items())[:8], 1):
        lines += [f"{number}. **{clean(title)}** ({len(evidence)} found). {clean(fix)}",
                  f"   - Example: {clean(str(evidence[0]))}"]
    return "\n".join(lines) + "\n"

if __name__ == "__main__":
    url = extract_url(os.getenv("REQUEST") or os.getenv("ISSUE_BODY", ""))
    scan = public_scan.run_public_crawl(url)
    print(report(asyncio.run(asyncio.wait_for(scan, public_scan.SCAN_TIMEOUT_SECONDS))["summary"]))
