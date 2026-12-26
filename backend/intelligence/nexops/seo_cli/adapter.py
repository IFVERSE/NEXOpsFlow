"""Read-only adapters. No worker, application or database bootstrap."""
import hashlib
import os
from urllib.parse import urlsplit

import httpx
from lxml import etree

from ..seo import crawler, diagnostics, net, pagespeed


class Failure(Exception):
    def __init__(self, code, reason):
        self.code = code
        super().__init__(reason)


GROUPS = {
    "metadata": "missing_title duplicate_title title_length missing_description duplicate_description h1 missing_canonical canonical_elsewhere",
    "structured_data": "bad_jsonld deprecated_schema",
    "indexability": "noindex missing_canonical canonical_elsewhere no_robots",
    "sitemap": "no_sitemap not_in_sitemap orphan",
    "internal_links": "http_error redirect_chain",
    "robots": "no_robots",
}
GROUPS["technical"] = " ".join(sorted(set(diagnostics.CATALOG) - set(" ".join(GROUPS.values()).split())))


def public(url):
    # A query can contain credentials. Preserve distinct identities without logging values.
    p = urlsplit(url)
    return p._replace(query=hashlib.sha256(p.query.encode()).hexdigest()[:16] if p.query else "",
                      fragment="").geturl()


async def execute(cfg, groups, routes, no_cache):
    if any(os.getenv(k) == "1" for k in ("NEXOPS_ALLOW_PRIVATE", "NEXOPS_PROXY")):
        raise Failure(2, "Disable private-network and proxy overrides")
    target = cfg.project.production_url.rstrip("/")
    cache, failures, invalid_maps = {}, [], []

    def check(url):
        try:
            cfg.project.check(url)
        except ValueError:
            raise PermissionError("Outside configured scope") from None

    async def fetch(url, validate_url=None):
        try:
            async def validate(candidate):
                if validate_url is not None:
                    await validate_url(candidate)
                check(candidate)

            await validate(url)
            if not no_cache and url in cache:
                return cache[url]
            r = await net.fetch(url, validate_url=validate)
            if r.status in (401, 403):
                raise Failure(4, "Access denied")
            if r.status in (408, 504, 310) or r.truncated:
                raise Failure(6, "Incomplete HTTP response")
            if r.status == 429 or r.status >= 500:
                raise Failure(5, "Remote service unavailable")
            if r.status == 200 and (urlsplit(url).path.endswith(".xml") or "<loc>" in r.text[:500]):
                try:
                    root = etree.fromstring(r.text.encode(), etree.XMLParser(resolve_entities=False, no_network=True))
                    kind = etree.QName(root).localname
                    expected = "url" if kind == "urlset" else "sitemap"
                    entries = root.findall("{*}" + expected)
                    if (kind not in ("urlset", "sitemapindex") or not entries
                            or any(not node.findtext("{*}loc", "").strip() for node in entries)):
                        invalid_maps.append(url)
                except etree.XMLSyntaxError:
                    invalid_maps.append(url)
            cache[url] = r
            return r
        except (TimeoutError, httpx.TimeoutException):
            failures.append(6)
            raise
        except (OSError, httpx.HTTPError):
            failures.append(5)
            raise
        except PermissionError:
            failures.append(4)
            raise
        except Failure as exc:
            failures.append(exc.code)
            raise

    if groups == ["performance"]:
        urls = [target + route for route in routes or ["/"]]
        result = {"pages": {}, "disallowed": [], "origin": target}
        findings = []
    else:
        scoped = routes or (["/"] if groups == ["robots"] else None)
        result = await crawler.crawl(target, max_pages=cfg.seo.max_pages, render="never",
                                     fetcher=fetch, routes=scoped, sitemap_only=groups == ["sitemap"],
                                     include_links="internal_links" in groups, discover_maps="sitemap" in groups)
        if failures:
            raise Failure(max(failures), "One or more requests failed")
        if result["limit_hit"] or result["maps_pending"] or any(not p["status"] for p in result["pages"].values()):
            raise Failure(6, "Crawl incomplete or scope exceeds limits")
        urls = sorted(result["pages"])
        redirects = []
        for url, page in result["pages"].items():
            if page.get("canonical") == result["origin"] and url == result["origin"] + "/":
                page["canonical"] = url
            if page.get("final") != url or 300 <= page["status"] < 400:
                redirects.append(url)
        codes = set(" ".join(GROUPS.get(g, "") for g in groups).split()) | {"http_error"}
        if scoped or groups == ["sitemap"]:
            codes.discard("orphan")
        findings = [f for f in diagnostics.diagnose(result) if f["code"] in codes]
        if redirects:
            findings.append({"code": "redirected_route", "severity": "high", "urls": sorted(redirects)})
        for code, affected in (
            ("robots_blocked", result["disallowed"]),
            ("invalid_sitemap", invalid_maps + result["failed_maps"] if "sitemap" in groups else []),
            ("foreign_sitemap_url", [u for u in result["sitemap_urls"] if not u.startswith(result["origin"] + "/")]),
        ):
            if affected:
                findings.append({"code": code, "severity": "critical",
                                 "urls": sorted(set(affected)) if code == "robots_blocked" else [target+"/sitemap.xml"]})
        if not urls and not findings:
            raise Failure(6, "No pages checked")
        if any(p["status"] < 300 and "title" not in p for p in result["pages"].values()) and (
                "metadata" in groups or "structured_data" in groups or "indexability" in groups):
            raise Failure(6, "No HTML to inspect")
    metrics = {}
    if "performance" in groups:
        limits = cfg.seo.performance
        for url in urls:
            if urlsplit(url).query:
                raise Failure(6, "PageSpeed requires query-free public URLs")
            data = await pagespeed.pagespeed(url)
            if not data["available"]:
                reason = data.get("reason", "")
                code = 6 if "Timeout" in reason else 4 if reason.endswith(("401", "403")) else 5
                raise Failure(code, "PageSpeed unavailable")
            metrics[url] = data["field"]
            for key, limit in (("lcp_ms", limits.lcp_threshold_ms), ("inp_ms", limits.inp_threshold_ms),
                               ("cls", limits.cls_threshold)):
                value = metrics[url].get(key)
                if value is None:
                    raise Failure(6, "Incomplete field metrics")
                if value > limit:
                    findings.append({"code": key, "severity": "high", "urls": [url]})
    for item in findings:
        item["urls"] = sorted(public(u) for u in item["urls"])
    return {"schema": 1, "target": target, "groups": groups, "routes": [public(r) for r in routes],
            "checked": sorted(public(u) for u in urls), "blocked": sorted(public(u) for u in result["disallowed"]),
            "findings": findings, "ai_crawler_access": result.get("ai_crawler_access"),
            "metrics": metrics, "complete": True}


def gate(report, cfg, baseline):
    if baseline:
        if any(baseline[k] != report[k] for k in ("target", "routes", "groups")):
            raise Failure(2, "Baseline scope differs")
        checked = set(report["checked"])
        if not set(baseline["checked"]) <= checked:
            raise Failure(6, "Baseline pages not rechecked")
        report["diff"] = diagnostics.compare(baseline["findings"], report["findings"], checked)
        if report["diff"]["unverified"]:
            raise Failure(6, "Incomplete comparison")
    aliases = {"error": "high", "warning": "medium", "info": "low"}
    levels = {aliases.get(s, s) for s in cfg.ci.fail_on}
    findings = report["findings"]
    def count(code):
        return sum(len(f["urls"]) for f in findings if f["code"] == code)
    counts = dict(critical_errors=sum(len(f["urls"]) for f in findings if f["severity"] == "critical"),
                  broken_internal_links=count("http_error"), missing_titles=count("missing_title"),
                  missing_descriptions=count("missing_description"))
    report["exceeded"] = [k for k, v in cfg.seo.thresholds.model_dump().items() if counts[k] > v]
    failed = (report["exceeded"] or report.get("diff", {}).get("new") or
              any(f["severity"] in levels or cfg.ci.policy == "strict" for f in findings))
    return int(bool(failed) and cfg.ci.policy != "advisory")
