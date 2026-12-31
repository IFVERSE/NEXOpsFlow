import base64
import json
import os
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def request(url, headers=None, body=None, method=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(url, data, headers or {}, method=method)
    try:
        with build_opener(NoRedirect).open(req, timeout=15) as response:
            content = response.read(1_000_001)
            if len(content) > 1_000_000:
                raise ValueError("Response too large")
            return content.decode("utf-8")
    except HTTPError as error:
        # Only log a validated PostgREST/SQLSTATE code, never the raw response,
        # URL, request body, headers, or exception (which can contain secrets).
        import re
        import logging
        raw = error.read(16_385)
        code = None
        if len(raw) <= 16_384:
            try:
                payload = json.loads(raw)
                if isinstance(payload, dict):
                    candidate = payload.get("code")
                    if isinstance(candidate, str) and re.fullmatch(r"(?:PGRST[0-9]{3}|[0-9A-Z]{5})", candidate):
                        code = candidate
            except (ValueError, UnicodeError):
                pass
        service = "PostgREST" if "/rest/v1/" in url else "GitHub API"
        status = error.code
        logging.getLogger(__name__).error(
            "%s request failed: HTTP %s, error_code=%s",
            service, status, code or "unavailable",
        )
        raise HTTPError("redacted", status, f"{service} request failed (error_code={code or 'unavailable'})", error.headers, None) from None


def publish(job, draft):
    if os.getenv("GITHUB_REPOSITORY", "").strip().lower().removesuffix(".git") == "ifverse/nexopsflow":
        raise PermissionError("Examtice needs a separate destination")
    name = job["task_type"]
    if job["status"] != "pushing" or not job["approved_by"] or name not in ("robots.txt", "sitemap.xml", "llms.txt"):
        raise PermissionError("Not approved")
    url = f"https://api.github.com/repos/{os.environ['GITHUB_REPOSITORY']}/contents/public/{name}"
    branch = os.environ["GITHUB_BRANCH"]
    headers = {"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"], "Content-Type": "application/json"}
    payload = {"branch": branch, "message": f"Publish approved {name} ({job['id']})",
               "content": base64.b64encode(draft["draft"].encode()).decode()}
    from urllib.parse import quote
    try:
        existing = json.loads(request(url + "?ref=" + quote(branch, safe=""), headers))
    except HTTPError as error:
        if error.code != 404 or draft["live_content"] is not None:
            raise
    else:
        if base64.b64decode(existing["content"]).decode() != draft["live_content"]:
            raise ValueError("Repository differs from reviewed version")
        payload["sha"] = existing["sha"]
    return json.loads(request(url, headers, payload, "PUT"))["commit"]["sha"]
