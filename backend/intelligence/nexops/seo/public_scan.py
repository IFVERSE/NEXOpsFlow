"""Unauthenticated, read-only public site scan primitives.

Public page contents are treated as untrusted evidence. No model is called here and
page body text is not persisted in the anonymous result.
"""
from __future__ import annotations

import ipaddress
import json
import re
import html
from collections import Counter
from urllib.parse import urlsplit, urlunsplit
from xml.etree import ElementTree

from . import crawler, net
from ..product import CANONICAL_HOST, NON_PRODUCTION_HOSTS, PRODUCT_HOSTS

MAX_PAGES = 10
SCAN_TIMEOUT_SECONDS = 120


def normalize_target(value: str) -> tuple[str, str]:
    value = value.strip()
    if len(value) > 2048:
        raise ValueError("Enter a website URL under 2,048 characters.")
    if not value:
        raise ValueError("Which public website should I scan? Enter a URL to continue.")
    if "://" not in value:
        found = re.search(r"(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:[a-z]{2,63})(?::\d{1,5})?(?:/[^\s<>\"']*)?", value, re.I)
        if not found:
            raise ValueError("Which public website should I scan? Enter a URL to continue.")
        value = "https://" + found.group(0).rstrip(".,;)")
    else:
        found = re.search(r"https?://[^\s<>\"']+", value, re.I)
        if found:
            value = found.group(0).rstrip(".,;)")
    try:
        parts = urlsplit(value)
        host = (parts.hostname or "").lower().rstrip(".")
        port = parts.port
    except ValueError:
        raise ValueError("Enter a valid public website URL.") from None
    if parts.scheme not in ("http", "https") or not host or parts.username or parts.password:
        raise ValueError("Only public HTTP or HTTPS websites can be scanned.")
    if port not in (None, 80, 443):
        raise ValueError("Only standard web ports can be scanned.")
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal", ".test", ".invalid", ".onion", ".arpa")):
        raise ValueError("Private and reserved hosts cannot be scanned.")
    try:
        address = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        address = None
    if address and (not address.is_global or address.is_multicast):
        raise ValueError("Private and reserved IP addresses cannot be scanned.")
    if not re.fullmatch(r"[a-z0-9.-]+", host) or ".." in host:
        raise ValueError("Enter a valid public website hostname.")
    scheme = parts.scheme.lower()
    path = parts.path or "/"
    return urlunsplit((scheme, host, path, parts.query, "")), host


def _xml_sitemap(urls: list[str]) -> str:
    root = ElementTree.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for url in sorted(set(urls)):
        ElementTree.SubElement(ElementTree.SubElement(root, "url"), "loc").text = url
    data = ElementTree.tostring(root, encoding="utf-8", xml_declaration=True)
    ElementTree.fromstring(data)
    return data.decode("utf-8")


def analyze_crawl(crawl: dict) -> tuple[dict, dict[str, tuple[str, str]]]:
    """Reduce crawler output to small evidence, findings and exportable files."""
    pages = crawl.get("pages", {})
    findings: list[dict] = []
    evidence_pages = []
    for url, page in pages.items():
        status = int(page.get("status") or 0)
        if status != 200:
            findings.append({"severity": "high" if status >= 400 or status == 0 else "medium",
                             "title": f"Page returned HTTP {status or 'no response'}",
                             "evidence": url, "fix": "Check the route and redirect it to the intended live page."})
            continue
        title = (page.get("title") or "").strip()
        description = (page.get("description") or "").strip()
        canonical = (page.get("canonical") or "").strip()
        headings = page.get("h1", [])
        if not title:
            findings.append({"severity": "medium", "title": "Page title is missing", "evidence": url,
                             "fix": "Add a unique title that describes this page."})
        elif len(title) > 70:
            findings.append({"severity": "low", "title": "Page title is long", "evidence": f"{len(title)} characters",
                             "fix": "Review whether the title can state the page topic more directly."})
        if not description:
            findings.append({"severity": "low", "title": "Meta description is missing", "evidence": url,
                             "fix": "Write a concise, page-specific description."})
        if not headings:
            findings.append({"severity": "medium", "title": "H1 heading is missing", "evidence": url,
                             "fix": "Add one visible H1 that describes the page."})
        if canonical and urlsplit(canonical).hostname not in (urlsplit(crawl["origin"]).hostname,):
            findings.append({"severity": "high", "title": "Canonical points outside this site", "evidence": canonical,
                             "fix": "Set the canonical URL to the preferred public URL on this website."})
        if page.get("bad_jsonld"):
            findings.append({"severity": "low", "title": "Structured data contains invalid JSON-LD", "evidence": str(page["bad_jsonld"]),
                             "fix": "Validate each JSON-LD script as JSON before publishing it."})
        word_count = int(page.get("words", 0))
        link_count = len(page.get("links", []))
        javascript_may_be_required = word_count < 50 and link_count == 0 and bool(page.get("scripted") or page.get("has_root_app"))
        evidence_pages.append({"url": url, "status": status, "response_time_ms": page.get("ms"),
                               "title": title[:200], "description": description[:320], "headings": headings[:5],
                               "heading_structure": page.get("headings", [])[:10],
                               "canonical": canonical, "robots": page.get("robots", ""),
                               "redirect_chain": page.get("chain", []), "final_url": page.get("final", url),
                               "structured_data_types": sorted(set(page.get("schema", []))),
                               "word_count": word_count, "link_count": link_count,
                               "javascript_may_be_required": javascript_may_be_required,
                               "content_verification": "unverified without rendering" if javascript_may_be_required else "raw HTML"})
        if javascript_may_be_required:
            findings.append({"severity": "high", "title": "Main content may require JavaScript rendering",
                             "evidence": url, "fix": "Server-render or pre-render the primary content so crawlers can read it without JavaScript.",
                             "verification": "unverified without rendering"})
    by_final = {page.get("final"): int(page.get("status") or 0) for page in pages.values() if page.get("final")}
    broken = set()
    for url, page in pages.items():
        for link in page.get("links", []):
            if urlsplit(link).hostname == urlsplit(crawl["origin"]).hostname and link in by_final and by_final[link] >= 400:
                broken.add(link)
    for link in sorted(broken):
        findings.append({"severity": "high", "title": "Broken internal link", "evidence": link,
                         "fix": "Update the link or restore the destination page."})

    response_times = sorted(int(p.get("ms") or 0) for p in pages.values() if p.get("status") == 200)
    ok_urls = [url for url, page in pages.items() if page.get("status") == 200]
    host = urlsplit(crawl["origin"]).hostname
    metadata = {page["url"]: page for page in evidence_pages}
    recommendations = []
    for url in ok_urls:
        page = metadata[url]
        if not page["canonical"]:
            recommendations.append(url)
    start_page = pages.get(crawl.get("start", ""), {})
    origin_host = urlsplit(crawl["origin"]).hostname or ""
    summary = {"origin": crawl["origin"], "pages_scanned": len(pages), "robots_txt_available": bool(crawl.get("robots_ok")),
               "default_product_host_status": ("canonical" if origin_host == CANONICAL_HOST else
                   "alias" if origin_host in PRODUCT_HOSTS else "non-production" if origin_host in NON_PRODUCTION_HOSTS else "other public host"),
               "canonical_product_host": CANONICAL_HOST if origin_host in PRODUCT_HOSTS | NON_PRODUCTION_HOSTS else None,
               "sitemap_found": bool(crawl.get("sitemap_ok")), "response_time_ms": start_page.get("ms"),
               "response_time_p75_ms": response_times[min(len(response_times) - 1, int((len(response_times) - 1) * .75))] if response_times else None,
               "core_web_vitals": "not available: no authorized CrUX data was supplied",
               "findings": findings, "pages": evidence_pages,
               "javascript_note": "Some pages appear to require JavaScript; browser rendering is disabled on the free worker."}
    is_default_product = host in PRODUCT_HOSTS | NON_PRODUCTION_HOSTS
    canonical_root = ("https://" + CANONICAL_HOST + "/") if is_default_product else crawl["origin"].rstrip("/") + "/"
    canonical_host = urlsplit(canonical_root).hostname
    allowed_source_hosts = PRODUCT_HOSTS | NON_PRODUCTION_HOSTS if is_default_product else {host}
    source_sitemap = [url for url in crawl.get("sitemap_urls", []) if urlsplit(url).hostname in allowed_source_hosts]
    def preferred_url(value):
        parts = urlsplit(value)
        # Examtice aliases and dev URLs all point to its reviewed production
        # canonical host. Other public sites retain their scanned host.
        scheme = "https" if is_default_product else parts.scheme
        return urlunsplit((scheme, canonical_host if is_default_product else parts.netloc, parts.path or "/", "", ""))
    sitemap_urls = sorted({preferred_url(url) for url in (source_sitemap or ok_urls)})[:5000]
    existing_disallows = []
    for line in (crawl.get("robots_text") or "").splitlines():
        field, separator, value = line.partition(":")
        if separator and field.strip().casefold() in ("user-agent", "allow", "disallow", "crawl-delay"):
            existing_disallows.append(f"{field.strip()}: {value.strip()}")
    robots_template = "# Review this generated file against your existing crawler policy before use.\n"
    if not any(line.casefold().startswith("user-agent:") for line in existing_disallows):
        robots_template += "User-agent: *\nAllow: /\n"
    robots_template += "\n".join(existing_disallows) + ("\n" if existing_disallows else "")
    robots_template += f"Sitemap: {canonical_root}sitemap.xml\n"
    canonical_snippets = "# Review each URL and preferred host before applying.\n\n" + "\n\n".join(
        f"<!-- {html.escape(preferred_url(url))} -->\n<link rel=\"canonical\" href=\"{html.escape(preferred_url(url), quote=True)}\">" for url in ok_urls) + "\n"
    files = {
        "sitemap.xml": ("application/xml", _xml_sitemap(sitemap_urls)),
        "robots.txt": ("text/plain; charset=utf-8", robots_template),
        "canonical-tags.html": ("text/html; charset=utf-8", canonical_snippets),
        "metadata.json": ("application/json", json.dumps({"canonical_host": canonical_host, "canonical_root": canonical_root,
            "pages_without_canonical": [preferred_url(url) for url in recommendations], "sitemap_complete_from_source": bool(source_sitemap) and len(source_sitemap) <= 5000,
            "sitemap_urls_exported": len(sitemap_urls), "sitemap_scope": "source sitemap URLs" if source_sitemap else "partial scanned-page sample",
            "source": "NEXOpsFlow public scan recommendations; review before use"}, indent=2) + "\n"),
        "structured-data.jsonld": ("application/ld+json", json.dumps({"@context": "https://schema.org", "@type": "WebSite",
            "url": canonical_root, "name": "Examtice" if is_default_product else host}, ensure_ascii=False, indent=2) + "\n"),
        "llms.txt": ("text/plain; charset=utf-8", "# " + host + "\n\n## Pages observed\n" + "".join(f"- {url}\n" for url in sitemap_urls)),
        "fix-report.md": ("text/markdown; charset=utf-8", "# Public scan fix report\n\n" +
            "Observed at scan time. Review all suggestions before applying.\n\n" + "\n".join(
                f"- **{item['severity'].title()}: {item['title']}** — {item['evidence']}\n  Fix: {item['fix']}"
                for item in findings) + "\n"),
        "README.md": ("text/markdown; charset=utf-8", "# Generated technical files\n\n"
            f"Source: {crawl['origin']} (measured during this scan).\n\n"
            f"The crawl inspected at most {MAX_PAGES} pages. The sitemap uses the public sitemap URLs when discovered; otherwise it contains only scanned pages and is partial.\n\n"
            "Review the canonical host, robots exclusions, route list and structured data before using these files. NEXOpsFlow did not publish them.\n"),
    }
    return summary, files


async def crawl_public_site(url: str, max_pages: int = MAX_PAGES) -> dict:
    """Return raw crawl data only to the in-memory tool runner plus a small public summary."""
    target, _ = normalize_target(url)
    result = await crawler.crawl(target, max_pages=max_pages, concurrency=2, delay=0.4,
                                 fetcher=net.fetch, render="never", max_rendered=0)
    summary, files = analyze_crawl(result)
    headings = Counter(heading.casefold().strip() for page in summary["pages"] for heading in page.get("headings", []) if heading.strip())
    summary["on_site_content_coverage"] = {"distinct_headings": len(headings), "repeated_headings": [
        {"heading": heading, "pages": count} for heading, count in headings.most_common(5) if count > 1],
        "limitation": "This is a sample of pages on this site; competitor and Search Console comparisons were not supplied."}
    return {"crawl": result, "summary": summary, "files": files}


async def run_public_crawl(url: str, intent: str = "Audit my site") -> dict:
    """Compatibility wrapper for callers that need the original report and files."""
    bundle = await crawl_public_site(url)
    bundle["summary"]["request_focus"] = intent
    return {"summary": bundle["summary"], "files": bundle["files"]}
