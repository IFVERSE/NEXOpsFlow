import json
import os
import time
import traceback
from urllib.error import HTTPError
from xml.etree import ElementTree as xml

from github_push import publish, request


def database(path, body=None, method=None):
    key = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
    headers = {"apikey": key, "Content-Type": "application/json"}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + key
    response = request(os.environ["SUPABASE_URL"].rstrip("/") + "/rest/v1/" + path, headers, body, method)
    return json.loads(response or "null")


def generate(name, root, routes):
    if name == "robots.txt":
        return f"User-agent: *\nAllow: /\nSitemap: {root}sitemap.xml\n"
    if name == "llms.txt":
        return "# Examtice\n\n## Pages\n" + "".join(f"- [{route}]({route})\n" for route in routes)
    tree = xml.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for route in routes:
        xml.SubElement(xml.SubElement(tree, "url"), "loc").text = route
    document = xml.tostring(tree, encoding="utf-8", xml_declaration=True)
    xml.fromstring(document)
    return document.decode()


def execute(job):
    path = f"jobs?id=eq.{job['id']}&status=eq.{job['status']}"
    def update(status, logs):
        database(path, {"status": status, "logs": logs}, "PATCH")

    try:
        if job["status"] == "pushing":
            draft = database("technical_files?job_id=eq." + job["id"])[0]
            update("completed", "Committed " + publish(job, draft))
            return
        root = job["target_url"]
        name = job["task_type"]
        routes = [root]
        for slug in os.getenv("PUBLIC_ROUTES", "").split(","):
            if slug and all(char.isalnum() or char in "-_/" for char in slug):
                routes.append(root + slug.lstrip("/"))
        routes = sorted(set(routes))
        results = []
        for route in routes:
            update("processing", "\n".join(results + ["Checking " + route]))
            try:
                page = request(route, {"User-Agent": "NEXOpsFlow/1.0", "Accept": "text/html"}).lower()
            except HTTPError as error:
                results.append(f"{route}: HTTP {error.code}; verify site access before indexing.")
                continue
            issues = [tag for tag in ("canonical", "description") if tag not in page]
            results.append(route + (": missing " + ", ".join(issues) if issues else ": reachable"))
        logs = "\n".join(results)
        if name == "audit":
            update("completed", logs)
            return
        if any(": HTTP " in result for result in results):
            raise ValueError("Unreachable routes")
        try:
            live = request(root + name, {"User-Agent": "NEXOpsFlow/1.0"})
        except HTTPError as error:
            if error.code != 404:
                raise
            live = None
        draft = generate(name, root, routes)
        database("technical_files", {"job_id": job["id"], "live_content": live, "draft": draft,
                 "explanation": {"changed": live != draft, "review": "Check all public routes and preserve intentional crawler exclusions before approving replacement."}})
        update("awaiting_approval", logs)
    except Exception:
        traceback.print_exc()
        update("failed", "Execution failed. Ask an operator to review worker logs and repository state.")


def poll():
    publishing = all(os.getenv(key) for key in ("GITHUB_TOKEN", "GITHUB_REPOSITORY", "GITHUB_BRANCH"))
    jobs = database("rpc/claim_seo", {"tenant": os.environ["EXAMTICE_ORG_ID"], "publishing": publishing})
    if jobs:
        execute(jobs[0])
    return bool(jobs)


if __name__ == "__main__":
    print("SEO worker started")
    while True:
        try:
            if poll():
                continue
        except Exception:
            traceback.print_exc()
        time.sleep(10)
