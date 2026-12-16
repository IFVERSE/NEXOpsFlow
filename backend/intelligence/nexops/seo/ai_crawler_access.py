"""Report robots.txt rules for selected AI crawlers without making network requests."""
from __future__ import annotations

from urllib.robotparser import RobotFileParser
from urllib.parse import urlsplit

AI_CRAWLERS = (
    {"agent": "GPTBot", "provider": "OpenAI", "purpose": "training crawl policy"},
    {"agent": "OAI-SearchBot", "provider": "OpenAI", "purpose": "search crawl policy"},
    {"agent": "ClaudeBot", "provider": "Anthropic", "purpose": "training crawl policy"},
    {"agent": "Claude-SearchBot", "provider": "Anthropic", "purpose": "search crawl policy"},
    {"agent": "PerplexityBot", "provider": "Perplexity", "purpose": "search crawl policy"},
    {"agent": "Google-Extended", "provider": "Google", "purpose": "extended use policy"},
    {"agent": "Amazonbot", "provider": "Amazon", "purpose": "crawl policy"},
    {"agent": "Applebot-Extended", "provider": "Apple", "purpose": "extended use policy"},
)


def analyze(robots_text: str, origin: str, paths: list[str] | None = None,
            *, policy_available: bool = True) -> dict:
    """Evaluate explicit robots rules for a bounded set of same-origin paths.

    `allowed` is unknown when robots.txt could not be fetched. This reports declared
    policy only; it does not verify crawler identity, actual crawling, or citations.
    """
    parsed_origin = urlsplit(origin)
    if (parsed_origin.scheme not in ("http", "https") or not parsed_origin.hostname
            or parsed_origin.username or parsed_origin.password
            or parsed_origin.path not in ("", "/") or parsed_origin.query or parsed_origin.fragment):
        raise ValueError("Expected a clean HTTP(S) origin")
    checked_paths = paths or ["/"]
    if len(checked_paths) > 50:
        raise ValueError("At most 50 paths may be checked")
    for path in checked_paths:
        parsed_path = urlsplit(path)
        if not path.startswith("/") or parsed_path.scheme or parsed_path.netloc or parsed_path.fragment:
            raise ValueError("Paths must be same-origin absolute paths")

    parser = RobotFileParser()
    parser.set_url(origin.rstrip("/") + "/robots.txt")
    parser.parse(robots_text.splitlines() if policy_available else [])
    crawlers = []
    for crawler in AI_CRAWLERS:
        crawlers.append({
            **crawler,
            "paths": [{"path": path, "allowed": parser.can_fetch(crawler["agent"], origin.rstrip("/") + path)
                       if policy_available else None} for path in checked_paths],
        })
    return {"policy_source": "robots.txt", "policy_available": policy_available,
            "checked_paths": checked_paths, "crawlers": crawlers,
            "limitations": "Declared robots rules only; this does not verify crawler identity, actual crawling, indexing, or AI citations."}
