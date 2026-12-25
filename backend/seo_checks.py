"""Read-only Examtice preflight. Never follow redirects or fetch arbitrary input."""
import re
import time
from datetime import datetime, timezone
from xml.etree import ElementTree as ET
from bs4 import BeautifulSoup
from github_push import request
from intelligence.nexops.product import CANONICAL_URL

ROOT = CANONICAL_URL
HEADERS = {"User-Agent": "NEXOpsFlow/1.0"}
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"


def locations(document):
    if "<!" in document:
        raise ValueError("Unsupported XML declaration")
    root = ET.fromstring(document)
    if root.tag != NS + "urlset" or not 1 <= len(root) <= 500:
        raise ValueError("Expected 1–500 sitemap entries")
    return [node.findtext(NS + "loc") or "" for node in root]


def check(content, live, robots):
    issues, results = [], []
    report = {"issues": issues, "pages": results, "matches": content.strip() == live.strip()}
    if robots:
        rules = re.findall(r"(?im)^disallow:\s*(\S+)", live)
        missing = sorted(set(rules) - set(re.findall(r"(?im)^disallow:\s*(\S+)", content)) - {"/"})
        if missing:
            issues.append("Lost exclusions: " + ", ".join(missing))
        if "Sitemap: " + ROOT + "sitemap.xml" not in content or "User-agent: *" not in content:
            issues.append("Check wildcard group and sitemap declaration")
        if re.search(r"(?im)^user-agent:\s*(GPTBot|ClaudeBot|Google-Extended|Applebot-Extended)\s*$", content):
            issues.append("Explicit AI groups conflict with managed edge rules")
        if re.search(r"(?im)^disallow:[ \t]*/[ \t]*$", content):
            issues.append("Check site-wide disallow")
    else:
        try:
            urls, previous = locations(content), locations(live)
        except (ValueError, ET.ParseError):
            return dict(report, ready=False, issues=["Invalid sitemap XML or unsupported size"])
        removed = sorted(set(previous) - set(urls))
        report.update(removed=removed, added=sorted(set(urls) - set(previous)), liveCount=len(previous), count=len(urls))
        if removed:
            issues.append(f"{len(removed)} live locations omitted. Reconcile before replacing.")
        if len(set(urls)) != len(urls):
            issues.append("Duplicate locations")
        for url in dict.fromkeys(urls):
            route = url.removeprefix(ROOT)
            if not url.startswith(ROOT) or not (
                re.fullmatch(r"(?:|(?:exams|practice|contact|faq|guide|blog|about|affiliates|cookie-policy|privacy-policy|terms-of-service)(?:/[a-zA-Z0-9_-]+)*/?)", route)
                or re.fullmatch(r"practice/test/[a-z0-9-]+\?class=[a-z0-9-]{1,160}", route)
            ):
                issues.append("Unverified route: " + url)
                continue
            try:
                time.sleep(0.25)
                soup = BeautifulSoup(request(url, HEADERS), "html.parser")
                canonical = soup.find("link", rel="canonical")
                directives = soup.find("meta", attrs={"name": "robots"})
                status = []
                if not canonical or canonical.get("href") not in ([ROOT, ROOT[:-1]] if url == ROOT else [url]):
                    status.append("Canonical: " + (canonical.get("href") or "missing") if canonical else "Missing canonical")
                if directives and "noindex" in directives.get("content", "").lower():
                    status.append("Noindex")
                if not soup.title or not soup.title.get_text(strip=True):
                    status.append("Missing title")
                results.append([url, "200 " + (", ".join(status) or "OK")])
                if status:
                    issues.append(url + ": " + ", ".join(status))
            except Exception as error:
                code = getattr(error, "code", "unavailable")
                results.append([url, str(code)])
                issues.append(url + ": " + str(code))
                if code in (403, 429):
                    break
    return dict(report, ready=not issues)


def run(database, workspace):
    rows = database("seo_candidates?workspace_id=eq." + workspace +
                    "&path=in.(public/robots.txt,public/sitemap.xml)&select=id,path,revision,content,state")
    for row in rows:
        if row["state"] not in ("staged", "pushed"):
            continue
        history = database("seo_checks?candidate=eq." + row["id"] + "&revision=eq." +
                           str(row["revision"]) + "&select=checked_at&order=id.desc&limit=1")
        if history and (datetime.now(timezone.utc) - datetime.fromisoformat(history[0]["checked_at"])).total_seconds() < 43200:
            continue
        live = request(ROOT + row["path"][7:], HEADERS)
        report = check(row["content"], live, row["path"].endswith(".txt"))
        database("seo_checks", dict(candidate=row["id"], revision=row["revision"], live_content=live, report=report))
        print(row["path"], len(report["issues"]), "issues", len(report["pages"]), "page checks", flush=True)
