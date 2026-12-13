"""Specialised agents. Each has a contract: a name, the tools it may use, and one run() method.
Agents ask questions (NeedInput) instead of guessing."""
from __future__ import annotations
import re
from urllib.parse import urlsplit
from . import calibration
from .orchestrator import NeedInput
from .seo import crawler, diagnostics, fixes, keywords
from .seo.net import fetch
from .seo.pagespeed import pagespeed
from .store import new_id

class Agent:
    name, tools = "agent", ()
    def __init__(self, engine):
        self.engine = engine
    def tool(self, name: str):
        if name not in self.tools:
            raise PermissionError(f"{self.name} may not use tool '{name}'")
        return self.engine.tools[name]
    def deliver(self, ctx, kind: str, title: str, content, status="draft"):
        """One deliverable per (request, kind), versioned."""
        rid = ctx["request"]["id"]
        old = next((d for d in self.engine.store.list("deliverable", rid) if d["kind"] == kind), None)
        doc = {"id": old["id"] if old else new_id("dlv"), "request_id": rid, "kind": kind, "title": title,
               "owner": ctx["request"]["owner"], "agent": self.name, "version": (old["version"] + 1) if old else 1,
               "status": status, "content": content}
        self.engine.store.put("deliverable", doc)
        return doc["id"]

class IntakeAgent(Agent):
    name = "request-intelligence"
    async def run(self, ctx, task):
        req = ctx["request"]
        url = req["inputs"].get("url") or next(iter(re.findall(r"https?://[^\s\"'<>]+|(?:[\w-]+\.)+[a-z]{2,}(?:/\S*)?", req["text"], re.I)), None)
        if req["type"] in ("seo_audit", "monitor"):
            if not url:
                raise NeedInput("Which verified website should I work on?", "url")
            url = url.rstrip(".,)")
            url = url if "://" in url else "https://" + url
            if not urlsplit(url).hostname:
                raise NeedInput("That URL looks invalid. What is the website address?", "url")
            req["inputs"]["url"] = url
            self.engine.update_inputs(req["id"], url=url)
            consent = req["inputs"].get("authorised")
            if consent is None:
                raise NeedInput(f"Do you own {url} or have permission to crawl it?", "authorised", ["yes", "no"])
            if consent != "yes":
                raise PermissionError("crawl not authorised")
        if req["type"] == "content_brief" and not req["inputs"].get("topic"):
            raise NeedInput("What topic or target query should the brief cover?", "topic")
        return {"url": url, "type": req["type"]}

class CrawlAgent(Agent):
    name, tools = "research", ("crawl",)
    async def run(self, ctx, task):
        url = ctx["request"]["inputs"]["url"]
        result = await self.tool("crawl")(url, max_pages=int(ctx["request"]["inputs"].get("max_pages", 100)))
        if not any(p["status"] == 200 and "title" in p for p in result["pages"].values()):
            raise RuntimeError(f"no readable HTML page at {url} (blocked by robots.txt, offline, or not HTML)")
        self.engine.store.put("crawl", {"id": f"{ctx['request']['id']}:{task['key']}",
                                        "request_id": ctx["request"]["id"], **result})
        return {"crawl_id": f"{ctx['request']['id']}:{task['key']}", "pages": len(result["pages"]),
                "limit_hit": result["limit_hit"]}

class TechnicalAgent(Agent):
    name, tools = "technical-seo", ("diagnose", "pagespeed")
    async def run(self, ctx, task):
        crawl = self.engine.store.get("crawl", ctx["outputs"]["crawl"]["crawl_id"])
        found = self.tool("diagnose")(crawl, self.engine.success_rates(), self.engine.impact(), self.engine.weights())
        speed = await self.tool("pagespeed")(crawl["start"])
        if crawl.get("render_error"):
            self.engine.store.log(ctx["request"]["id"], self.name, "crawl.render_unavailable", reason=crawl["render_error"])
        coverage = {"pages": len(crawl["pages"]), "limit_hit": crawl["limit_hit"],
                    "blocked": len(crawl["disallowed"]), "errors": sum(
                        p["status"] == 0 or p["status"] >= 400 for p in crawl["pages"].values())}
        result = {"findings": found, "pagespeed": speed, "coverage": coverage}
        self.deliver(ctx, "findings", "Technical findings", result)
        return result

class KeywordAgent(Agent):
    name, tools = "keyword-intelligence", ("keywords",)
    async def run(self, ctx, task):
        inputs = ctx["request"]["inputs"]
        if "gsc_csv" not in inputs:
            raise NeedInput("Paste a Search Console performance export (CSV), or type 'skip'.", "gsc_csv")
        if inputs["gsc_csv"].strip().lower() == "skip":
            return {"available": False, "reason": "no search data supplied"}
        try:
            result = self.tool("keywords")(inputs["gsc_csv"], self.engine.fitted_curve(inputs.get("url", "")))
        except ValueError as e:
            raise NeedInput(f"I couldn't read that CSV ({e}). Paste it again, or type 'skip'.", "gsc_csv")
        self.deliver(ctx, "keywords", "Keyword opportunities", result)
        return {"available": True, **result}

class PlanningAgent(Agent):
    name, tools = "planning", ("fixes",)
    async def run(self, ctx, task):
        crawl = self.engine.store.get("crawl", ctx["outputs"]["crawl"]["crawl_id"])
        found = ctx["outputs"]["diagnose"]["findings"]
        proposed = self.tool("fixes")(found, crawl)
        kw = ctx["outputs"].get("keywords", {})
        plan = {"website": crawl["origin"],
                "top_findings": [{k: f[k] for k in ("code", "severity", "priority", "effort", "explanation", "recommendation")} | {"affected": len(f["urls"])}
                                 for f in found[:10]],
                "search_data_available": bool(kw.get("available", "opportunities" in kw)),
                "top_keywords": kw.get("opportunities", [])[:10], "proposed_changes": proposed}
        self.deliver(ctx, "plan", "Implementation plan and proposed changes", plan, "awaiting_approval")
        return plan

class VerifyAgent(Agent):
    name, tools = "quality-assurance", ("crawl", "diagnose")
    async def run(self, ctx, task):
        req = ctx["request"]
        crawl = await self.tool("crawl")(req["inputs"]["url"], max_pages=int(req["inputs"].get("max_pages", 100)))
        after = self.tool("diagnose")(crawl)
        before = ctx["outputs"]["diagnose"]["findings"]
        inspected = {url for url, p in crawl["pages"].items()
                     if p["status"] == 200 and p.get("final") == url and "title" in p}
        diff = diagnostics.compare(before, after, inspected)
        targeted = {(c["code"], c["target"]) for c in ctx["outputs"]["plan"]["proposed_changes"]}
        codes = {c for c, _ in targeted}
        results = []
        for code, url in sorted(targeted):
            state = "unverified"
            if code == "not_in_sitemap":
                affected = next(f["urls"] for f in before if f["code"] == code)
                if crawl["sitemap_ok"]:
                    state = "resolved" if set(affected) <= set(crawl["sitemap_urls"]) else "remaining"
            else:
                for bucket in ("remaining", "resolved"):
                    if {"code": code, "url": url} in diff[bucket]:
                        state = bucket
            if code == "missing_canonical" and state == "resolved":
                if crawler.normalise(crawl["pages"][url]["canonical"]) != url:
                    state = "remaining"
            results.append({"code": code, "url": url, "status": state})
        diff["checks"] = results
        open_items = [x for x in results if x["status"] != "resolved"]
        status = "failed" if open_items else "verified" if results else "no_proposals"
        self.deliver(ctx, "verification", "Verification evidence", diff, status)
        decision = req["inputs"].get("verify_decision")
        self.engine.update_inputs(req["id"], verify_decision=None)
        if open_items and req["inputs"].get("asset"):
            raise NeedInput(f"{len(open_items)} proposed fixes are still unresolved or unverified. "
                            "Review the verification evidence and recheck after deployment.", "verify_decision", ["recheck"])
        if open_items and decision != "accept-gap":
            raise NeedInput(f"{len(open_items)} planned fix(es) are not live yet (see Verification). Deploy, then "
                            "choose 'recheck', or accept the gap.", "verify_decision", ["recheck", "accept-gap"])
        for code in codes:
            urls = [x["url"] for x in results if x["code"] == code and x["status"] == "resolved"]
            if urls:
                self.engine.record_fix(req["id"], code, urls)
        for code in codes:
            self.engine.record_outcome(req["id"], code, not any(x["code"] == code for x in open_items))
        return {**diff, "gap_accepted": bool(open_items)}

class BriefAgent(Agent):
    name = "content-intelligence"
    async def run(self, ctx, task):
        topic = ctx["request"]["inputs"]["topic"]
        outline = await self.engine.llm.complete("You write concise, people-first SEO content briefs.", {"topic": topic})
        brief = {"topic": topic, "intent": keywords.intent(topic), "source": "model suggestion" if outline else "template",
                 "outline": outline or "Audience:\nQuestion this page answers:\nFirst-hand material we can offer:\n"
                                       "Sections:\nInternal links:\nHow we will check accuracy:"}
        self.deliver(ctx, "brief", f"Content brief: {topic}", brief, "awaiting_approval")
        return brief

class ReportAgent(Agent):
    name = "reporting"
    async def run(self, ctx, task):
        o, req = ctx["outputs"], ctx["request"]
        lines = [f"# {req['text']}", "", "## Evidence"]
        if "diagnose" in o:
            lines.append(f"- Pages crawled: {o['crawl']['pages']}{' (page limit reached)' if o['crawl']['limit_hit'] else ''}")
            lines.append(f"- Finding types: {len(o['diagnose']['findings'])}")
            lines += [f"  - [{f['severity']}] {f['code']}: {len(f['urls'])} URL(s), priority {f['priority']}" for f in o["diagnose"]["findings"]]
        if "verify" in o:
            v = o["verify"]
            lines.append(f"- Approved fixes checked: {len(v.get('checks', []))}")
            lines.extend(f"  - {x['code']} · {x['url']} · {x['status']}" for x in v.get("checks", []))
            lines += [f"- Verified resolved: {len(v['resolved'])}", f"- Still present: {len(v['remaining'])}",
                      f"- Not re-checked: {len(v['unverified'])}", f"- New: {len(v['new'])}"]
            if v["gap_accepted"]:
                lines.append("- **Completed with an accepted gap.**")
        for key in ("approval",):
            if key in o:
                lines.append(f"- Approved by {o[key]['approved_by']} (content hash {o[key]['hash'][:12]})")
        for key in ("implement", "publish", "execute"):
            if key in o:
                lines.append(f"- Implementation evidence from {o[key]['by']}: {o[key]['evidence']}")
        lines += ["", "Technical completion is not the same as ranking improvement; measure that over later weeks."]
        report = "\n".join(lines)
        self.deliver(ctx, "report", "Outcome report", report, "final")
        return {"report": report}

AGENTS = {"intake": IntakeAgent, "crawl": CrawlAgent, "technical": TechnicalAgent, "keywords": KeywordAgent,
          "planning": PlanningAgent, "verify": VerifyAgent, "brief": BriefAgent, "report": ReportAgent}
TOOLS = {"crawl": lambda url, **kw: crawler.crawl(url, fetcher=fetch, **kw), "diagnose": diagnostics.diagnose,
         "pagespeed": pagespeed, "keywords": lambda text, fitted=None: keywords.analyse(keywords.parse_csv(text), fitted),
         "fixes": fixes.propose}
