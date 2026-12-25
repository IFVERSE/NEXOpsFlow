"""Build a provenance-stamped Examtice SEO report from exported CSV files.

Usage: python backend/intelligence/examtice_report.py "C:/path/to/export-folder"
The report deliberately treats Search Console average positions as period averages,
not live rank checks. No provider credentials or paid services are required.
"""
from __future__ import annotations

import argparse
import csv
import html
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUTPUT = Path.home() / ".nexopsflow-private" / "examtice-reports"
STAMP = "2026-12-18"


def read_csv(root: Path, name: str) -> list[dict[str, str]]:
    path = root / name
    if not path.is_file():
        return []
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream))


def metric_rows(rows: list[dict[str, str]], dimension: str) -> list[dict[str, Any]]:
    result = []
    for row in rows:
        label = (row.get(dimension) or "").strip()
        if not label:
            continue
        clicks = float((row.get("Clicks") or "0").replace(",", ""))
        impressions = float((row.get("Impressions") or "0").replace(",", ""))
        ctr = (row.get("CTR") or "0").replace("%", "")
        position = float((row.get("Position") or "0").replace(",", ""))
        result.append({"value": label, "clicks": clicks, "impressions": impressions,
                       "ctr": float(ctr) / 100, "position": position})
    return result


def sum_metrics(rows: list[dict[str, Any]]) -> dict[str, int]:
    return {"clicks": round(sum(row["clicks"] for row in rows)),
            "impressions": round(sum(row["impressions"] for row in rows))}


def source_record(name: str, scope: str, retrieved: str = STAMP) -> dict[str, str]:
    return {"name": name, "scope": scope, "retrieved_at": retrieved}


def compact_live_crawl(path: Path | None) -> dict[str, Any] | None:
    if path is None or not path.is_file():
        return None
    raw = json.loads(path.read_text(encoding="utf-8"))
    crawl = raw["crawl"]
    pages = []
    for url, page in crawl.get("pages", {}).items():
        pages.append({"url": url, "status": page.get("status"), "response_ms": page.get("ms"),
                      "title": page.get("title", ""), "canonical": page.get("canonical", ""),
                      "h1_count": len(page.get("h1", [])), "words": page.get("words", 0),
                      "schema": page.get("schema", []), "robots": page.get("robots", ""),
                      "x_robots": page.get("x_robots", "")})
    target_path = "/exams/6a03134b46e9a202c00bd473"
    target = next((page for page in pages if urlparse(page["url"]).path == target_path), None)
    findings = [{"code": row["code"], "severity": row["severity"], "priority": row["priority"],
                 "affected_pages": len(row["urls"]), "sample_urls": row["urls"][:3],
                 "explanation": row["explanation"], "recommendation": row["recommendation"]}
                for row in raw.get("findings", [])]
    return {"status": "complete", "source": raw.get("source", "NEXOpsFlow live site crawler"),
            "retrieved_at": raw["retrieved_at"], "scope": raw["scope"],
            "origin": crawl["origin"], "start": crawl["start"], "robots_ok": crawl["robots_ok"],
            "sitemap_ok": crawl["sitemap_ok"], "page_count": len(pages), "rendered": crawl.get("rendered", 0),
            "render_error": crawl.get("render_error"), "pages": pages, "target": target, "findings": findings}


def build_report(source: Path, live_crawl_path: Path | None = None) -> dict[str, Any]:
    query_rows = metric_rows(read_csv(source, "Queries.csv"), "Top queries")
    page_rows = metric_rows(read_csv(source, "Pages.csv"), "Top pages")
    country_rows = metric_rows(read_csv(source, "Countries.csv"), "Country")
    device_rows = metric_rows(read_csv(source, "Devices.csv"), "Device")
    link_rows = read_csv(source, "examtice.com-Top target pages-2026-12-18.csv")
    chart = read_csv(source, "Chart.csv")
    metadata = {row.get("Property", ""): row.get("Value", "")
                for row in read_csv(source, "Metadata.csv")}
    filters = {row.get("Filter", ""): row.get("Value", "")
               for row in read_csv(source, "Filters.csv")}

    dates = [row.get("Date", "") for row in chart if row.get("Date")]
    latest_cwv = chart[-1] if chart else {}
    cwv_start = chart[0] if chart else {}
    devices_total = sum_metrics(device_rows)
    queries_total = sum_metrics(query_rows)
    pages_total = sum_metrics(page_rows)
    query_gap = {key: devices_total[key] - queries_total[key] for key in devices_total}
    page_gap = {key: pages_total[key] - devices_total[key] for key in devices_total}
    alert_path = "/exams/6a03134b46e9a202c00bd473"
    alert_rows = [row for row in page_rows if row["value"].rstrip("/").endswith(alert_path)]

    topic_patterns = {
        "JAMB / UTME": re.compile(r"\b(jamb|utme|matriculation)\b", re.I),
        "WAEC": re.compile(r"\bwaec\b", re.I),
        "NECO": re.compile(r"\bneco\b", re.I),
        "SAT": re.compile(r"\bsat\b", re.I),
        "ICAN": re.compile(r"\bican\b", re.I),
        "NDA / recruitment": re.compile(r"\b(nda|dssc|ssc|recruitment|icpc)\b", re.I),
        "Readiness / syllabus": re.compile(r"(readiness|syllabus|subject combination)", re.I),
    }
    topic_clicks = {name: sum(row["clicks"] for row in query_rows if pattern.search(row["value"]))
                    for name, pattern in topic_patterns.items()}
    topic_impressions = {name: sum(row["impressions"] for row in query_rows if pattern.search(row["value"]))
                         for name, pattern in topic_patterns.items()}

    opportunities = [
        {"priority": "P1", "opportunity": "Repair mobile Core Web Vitals and validate representative exam pages",
         "evidence": f"CWV export reports {latest_cwv.get('Poor', 'unavailable')} poor URLs and "
                     f"{latest_cwv.get('Need improvement', 'unavailable')} needing improvement on {latest_cwv.get('Date', 'unavailable')}.",
         "impact": "High", "effort": "Medium", "lead_potential": "Medium", "owner": "Engineering"},
        {"priority": "P1", "opportunity": "Improve titles and snippets for high-impression low-CTR landing pages",
         "evidence": "Top-page and query exports include pages with hundreds of impressions and CTR below 1%.",
         "impact": "High", "effort": "Low", "lead_potential": "Medium", "owner": "SEO + Editorial"},
        {"priority": "P1", "opportunity": "Make live canonical exam hubs and practice routes discoverable in a verified sitemap",
         "evidence": "GSC export contains 409 page rows; the supplied 102-row target-page export includes exam and practice URLs. Route/indexability status is not established by these exports.",
         "impact": "High", "effort": "Medium", "lead_potential": "High", "owner": "Engineering"},
        {"priority": "P2", "opportunity": "Build original JAMB/WAEC/NECO subject and readiness clusters with useful practice",
         "evidence": "Current query export has observed exam-related queries; exact query-to-landing-page mapping is unavailable.",
         "impact": "High", "effort": "High", "lead_potential": "High", "owner": "SEO + Product + Editorial"},
        {"priority": "P2", "opportunity": "Add a useful, consent-based readiness-test lead capture path",
         "evidence": "Product opportunity based on the requested conversion goal; signup baseline is unavailable.",
         "impact": "Medium", "effort": "Medium", "lead_potential": "High", "owner": "Product + Growth"},
        {"priority": "P3", "opportunity": "Earn educator and school-community links with original study resources",
         "evidence": "No backlink export/provider data was supplied; link counts and referring domains are unavailable.",
         "impact": "Medium", "effort": "High", "lead_potential": "Medium", "owner": "Partnerships"},
    ]

    live_crawl = compact_live_crawl(live_crawl_path)
    report: dict[str, Any] = {
        "title": "Examtice SEO Ranking & Growth Report",
        "brand": {"name": "Examtice", "tagline": "Prepare. Practise. Excel!"},
        "as_of": STAMP,
        "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "property": metadata.get("Property", "https://www.examtice.com/"),
        "metadata": metadata,
        "live_crawl": live_crawl,
        "filters": filters,
        "period": {"label": filters.get("Date", "Last 7 days"),
                   "cwv_start": dates[0] if dates else None,
                   "cwv_end": dates[-1] if dates else None,
                   "limitations": "No 3-month or 12-month Search Console export was supplied."},
        "performance": {
            "sitewide_proxy": {**devices_total, "ctr": devices_total["clicks"] / devices_total["impressions"] if devices_total["impressions"] else 0,
                               "source": "Devices.csv aggregate; Google Search Console export"},
            "query_export": {"rows": len(query_rows), **queries_total,
                             "coverage_note": "Query rows are incomplete relative to device totals; anonymized and omitted queries may contribute."},
            "page_export": {"rows": len(page_rows), **pages_total,
                            "reconciliation_note": "Page export totals differ from device totals; do not combine these rows as a property-wide total."},
            "query_total_gap_to_devices": query_gap,
            "page_total_gap_to_devices": page_gap,
            "top_queries": sorted(query_rows, key=lambda row: (-row["impressions"], row["position"]))[:20],
            "top_pages": sorted(page_rows, key=lambda row: (-row["clicks"], -row["impressions"]))[:20],
            "striking_distance_queries": sorted(
                (row for row in query_rows if row["impressions"] >= 30 and 4 <= row["position"] <= 15),
                key=lambda row: (-row["impressions"], row["position"]))[:20],
            "devices": device_rows,
            "countries": sorted(country_rows, key=lambda row: -row["impressions"])[:15],
            "query_topic_clicks": topic_clicks,
            "query_topic_impressions": topic_impressions,
        },
        "technical": {
            "cwv": {"latest": latest_cwv,
                    "start": cwv_start,
                    "trend": [{"date": row.get("Date", ""),
                               "poor": int((row.get("Poor") or "0").replace(",", "")),
                               "needs_improvement": int((row.get("Need improvement") or "0").replace(",", "")),
                               "good": int((row.get("Good") or "0").replace(",", ""))}
                              for row in chart if row.get("Date")],
                    "days": len(chart),
                    "source": "Chart.csv, Google Search Console Core Web Vitals export; mobile filter from Metadata.csv"},
            "internal_links": {"rows": len(link_rows),
                               "top": [{"url": row.get("Target page", ""),
                                        "links": int(row.get("Internal links", "0").replace(",", ""))}
                                       for row in link_rows[:20]],
                               "note": "Counts are from the supplied GSC Links target-page export, not a fresh site crawl."},
            "indexing": {"status": "Data unavailable", "reason": "No URL Inspection or Page Indexing export was supplied."},
            "crawlability": ({"status": "Observed in a 12-page live crawl", "robots_ok": live_crawl["robots_ok"],
                              "sitemap_ok": live_crawl["sitemap_ok"], "source": live_crawl["source"],
                              "retrieved_at": live_crawl["retrieved_at"],
                              "scope_note": "Sampled, raw-HTML, read-only crawl; not a full inventory or indexing report."}
                             if live_crawl else
                             {"status": "Data unavailable", "reason": "No live crawl artifact was supplied."}),
            "schema": {"status": "Data unavailable", "reason": "No representative page HTML or live structured-data test result was supplied."},
            "backlinks": {"status": "Data unavailable", "reason": "No GSC Links export or backlink provider is connected; current registry marks backlink providers as incoming development."},
        },
        "alerts": [
            {"title": "Mobile LCP alert: all reported pages load slowly",
             "source": "User-provided Search Console alert; supplied mobile CWV Chart.csv",
             "alert_text": "100% of your pages load slowly (LCP)",
             "evidence": {"chart_start": cwv_start, "chart_latest": latest_cwv, "chart_days": len(chart)},
             "action": "Run mobile PageSpeed Insights for the homepage and alert URL; record LCP, TTFB, LCP element, and render/load delay. Then run the authenticated NEXOpsFlow Engineering Website SEO Audit for the verified Examtice hostname. Prioritize the measured LCP element before changing code.",
             "page_speed_url": "https://pagespeed.web.dev/analysis?url=https%3A%2F%2Fexamtice.com%2Fexams%2F6a03134b46e9a202c00bd473",
             "remediation": ["If the LCP element is an above-the-fold image, serve correctly sized AVIF/WebP, set dimensions and high fetch priority, and do not lazy-load it.",
                             "Reduce server response time and avoid render-blocking CSS/JavaScript on the LCP route.",
                             "Use font-display: swap and limit above-the-fold font weights; verify changes with repeat mobile tests and later field CWV data."],
             "measurement": "Compare mobile LCP field data and lab diagnostics for the same URL/device before and after deployment; include field sample availability and dates."},
            {"title": "Click-change alert: inspect the recently active exam page",
             "source": "User-provided Search Console alert; supplied Pages.csv export",
             "url": "https://examtice.com/exams/6a03134b46e9a202c00bd473",
             "alert_text": "A page recently got more clicks than usual. Check this page's performance to investigate further.",
             "comparison": "The alert's comparison period and click increase were not supplied, so the change size is unavailable.",
             "gsc_rows": alert_rows,
             "investigation": ["Compare the alert period with an equal-length prior period by query, country, device, CTR and average position.",
                              "Check canonical and redirect behavior: Pages.csv has separate apex and www rows for this path.",
                              "Review content freshness, page availability and the primary practice-test/signup CTA; compare organic leads in first-party analytics."],
             "measurement": "Record alert date/range, clicks, impressions, CTR, average position, device/country, canonical URL and organic signups. Do not infer sales lift without analytics evidence."}
        ],
        "rankings": {"status": "Data unavailable", "reason": "GSC positions are period averages, not live exact ranks; no SERP provider or locale/device tracking run is configured.",
                     "keywords": ["JAMB past questions", "WAEC past questions", "NECO past questions", "SAT practice",
                                  "ICAN questions", "NDA past questions", "recruitment past questions", "CBT practice",
                                  "readiness test", "exam syllabus", "subject past questions"]},
        "competitors": [{"domain": "myschool.ng", "status": "Public product pages observed; rankings/backlinks unavailable",
                          "observations": ["Search result for JAMB CBT page describes exam simulation, subject selection, practice/mock modes and topic video lessons.",
                                           "Public home search result presents CBT, syllabus, past questions, Q&A, video lessons and paid access offers."],
                          "opportunities": ["Differentiate with a transparent free readiness assessment and explanations where Examtice has verified content.",
                                            "Create original subject/year pages and clear links from topic guides into practice tests.",
                                            "Use opt-in email/WhatsApp capture tied to user-requested score reports; get consent before messaging."],
                          "sources": ["https://myschool.ng/classroom/exam/jamb", "https://myschool.ng/"]},
                         {"domain": "myschool.org", "status": "Not a verified Nigerian exam-prep competitor",
                          "observations": ["Search results point to a US school portal and SmartStart resources; no matching Nigerian JAMB/WAEC product was verified."],
                          "sources": ["https://myschool.org/SmartStart/"]}],
        "opportunities": opportunities,
        "roadmap": [
            {"month": 1, "weeks": "1-2", "owner": "Engineering + SEO", "deliverable": "Confirm canonical host; validate robots, sitemap, representative live routes, metadata and schema; resolve observed CWV issues.", "kpi": "All approved canonical URLs return 200 and are represented once in the sitemap; baseline CWV groups captured.", "measurement": "HTTP checks, Google Search Console Sitemaps/URL Inspection, Core Web Vitals."},
            {"month": 1, "weeks": "3-4", "owner": "SEO + Editorial", "deliverable": "Map query export to actual landing URLs; improve high-impression low-CTR snippets; link legal/system pages less prominently than exam hubs where current navigation allows.", "kpi": "Record query/page baseline and CTR for the selected page set; no unmeasured traffic target.", "measurement": "Fresh 28-day and 3-month GSC exports with stable filters."},
            {"month": 2, "weeks": "5-6", "owner": "Product + Editorial", "deliverable": "Publish or improve original JAMB/WAEC/NECO hubs and subject/year pages only where useful verified content exists.", "kpi": "100% of launch pages have unique title, description, canonical, visible content and internal links.", "measurement": "Route/content QA; GSC impressions and indexed status."},
            {"month": 2, "weeks": "7-8", "owner": "Product + Growth", "deliverable": "Pilot a free readiness test with score explanation and consent-based signup; distribute original short-form lessons.", "kpi": "Instrument readiness starts, completions and consented leads; baseline first, set growth target after 4 weeks.", "measurement": "First-party analytics events and CRM signup records."},
            {"month": 3, "weeks": "9-10", "owner": "Partnerships + Editorial", "deliverable": "Offer original teacher/school study resources and seek relevant earned links; do not buy or automate link placement.", "kpi": "Track verified referring pages and leads by source; no backlink target until a baseline exists.", "measurement": "GSC Links export plus manual referring-page validation."},
            {"month": 3, "weeks": "11-12", "owner": "SEO + Product", "deliverable": "Publish fair comparison content only after product claims are verified; refine the readiness funnel from observed conversion data.", "kpi": "Compare same-length GSC periods for clicks/impressions/CTR/average position and measured leads.", "measurement": "GSC exports and first-party conversion events; targets set after baseline comparison."},
        ],
        "targets": {"type": "Targets, not predictions", "baseline": devices_total,
                    "targets": ["0 indexable URLs blocked by robots policy", "100% canonical live launch routes in the sitemap exactly once",
                                "100% launched pages with unique title, description, canonical and useful content",
                                "Goal: top 5 for an agreed tracked keyword set; collect live country/device SERP baselines before measuring movement",
                                "Track organic readiness-test starts, completions, consented leads and sales; set a numeric conversion target after a measured baseline",
                                "Capture a 28-day and 3-month GSC baseline before setting impression/click growth targets"]},
        "data_gaps": [
            "Search Console export is filtered to Mobile, Web search, Last 7 days; no 3/12-month comparison is possible.",
            "Query and page exports do not reconcile with device totals (the query export is incomplete; page totals also differ).",
            "No exact live rank tracker, SERP features, ranking URL mapping or keyword volume/difficulty provider is configured.",
            "No URL Inspection results or indexing reasons were supplied; a crawlable sitemap does not prove Google indexed its URLs.",
            "No backlink/referring-domain source or export was supplied.",
            "No analytics signup/lead events were supplied; lead baseline is unavailable.",
            "The live crawl is a 12-page raw-HTML sample; it does not establish full sitemap coverage, rendered content, page depth, or complete internal linking.",
            "Competitor domain myschool.org does not match the verified Nigerian exam-prep results for myschool.ng."
        ],
        "sources": [
            source_record("Metadata.csv + Filters.csv", "GSC export scope: Mobile, Web search, Last 7 days"),
            source_record("Devices.csv", "Property-level device aggregate baseline; 62 clicks, 7,415 impressions"),
            source_record("Queries.csv", f"Query rows: {len(query_rows)}; export total {queries_total['clicks']} clicks, {queries_total['impressions']} impressions"),
            source_record("Pages.csv", f"Page rows: {len(page_rows)}; export total {pages_total['clicks']} clicks, {pages_total['impressions']} impressions"),
            source_record("Chart.csv", f"Mobile Core Web Vitals snapshot: {dates[0] if dates else 'unavailable'} to {dates[-1] if dates else 'unavailable'}"),
            source_record("examtice.com-Top target pages-2026-12-18.csv", "GSC internal links target-page counts; not a crawl"),
            source_record("Live search result review", "Myschool.ng public product/search snippets; retrieved 2026-12-18"),
            source_record("Repository integration catalog", "Backlink and direct SERP provider status"),
        ],
    }
    return report


def build_html(report: dict[str, Any]) -> str:
    safe = html.escape
    totals = report["performance"]["sitewide_proxy"]
    cwv = report["technical"]["cwv"]["latest"]
    pages = report["performance"]["top_pages"][:8]
    queries = report["performance"]["striking_distance_queries"][:8]
    opportunities = report["opportunities"]
    roadmap = report["roadmap"]
    gaps = report["data_gaps"]
    sources = report["sources"]

    def table(rows: list[dict[str, Any]], headers: tuple[str, ...], keys: tuple[str, ...]) -> str:
        head = "".join(f"<th>{safe(title)}</th>" for title in headers)
        body = "".join("<tr>" + "".join(f"<td>{safe(str(row.get(key, '')))}</td>" for key in keys) + "</tr>" for row in rows)
        return f"<div class='table-wrap'><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table></div>"

    page_rows = [{"page": row["value"].replace("https://www.examtice.com", ""), "clicks": int(row["clicks"]),
                  "impressions": int(row["impressions"]), "ctr": f"{row['ctr']*100:.2f}%", "position": f"{row['position']:.2f}"} for row in pages]
    query_table = [{"query": row["value"], "clicks": int(row["clicks"]), "impressions": int(row["impressions"]),
                    "ctr": f"{row['ctr']*100:.2f}%", "avg position": f"{row['position']:.2f}"} for row in queries]
    opportunities_html = "".join(f"<article class='opportunity'><b>{safe(item['priority'])}</b><h3>{safe(item['opportunity'])}</h3><p>{safe(item['evidence'])}</p><small>Impact: {safe(item['impact'])} · Effort: {safe(item['effort'])} · Lead potential: {safe(item['lead_potential'])} · Owner: {safe(item['owner'])}</small></article>" for item in opportunities)
    roadmap_html = "".join(f"<article class='week'><span>MONTH {item['month']} · WEEKS {safe(item['weeks'])}</span><h3>{safe(item['deliverable'])}</h3><p><b>Owner:</b> {safe(item['owner'])} · <b>KPI:</b> {safe(item['kpi'])}</p><p><b>Measure:</b> {safe(item['measurement'])}</p></article>" for item in roadmap)
    gaps_html = "".join(f"<li>{safe(gap)}</li>" for gap in gaps)
    sources_html = "".join(f"<li><b>{safe(item['name'])}</b> · {safe(item['scope'])} · retrieved {safe(item['retrieved_at'])}</li>" for item in sources)
    target_lines = "".join(f"<li>{safe(target)}</li>" for target in report["targets"]["targets"])
    alert_html = "".join(
        f"<article class='opportunity'><b>EXECUTABLE ACTION</b><h3>{safe(alert['title'])}</h3>"
        f"<p>{safe(alert['alert_text'])}</p><p>{safe(alert.get('action', alert.get('comparison', '')))}</p>"
        f"<p class='small'>{safe(str(alert.get('gsc_rows', '')))}</p></article>"
        for alert in report["alerts"]
    )
    crawl = report.get("live_crawl")
    crawl_html = ""
    if crawl and crawl.get("status") == "complete":
        target = crawl.get("target") or {}
        crawl_findings = [{"issue": f"{row['severity'].title()}: {row['code'].replace('_', ' ')}",
                           "pages": row["affected_pages"], "recommendation": row["recommendation"]}
                          for row in crawl["findings"]]
        crawl_pages = [{"url": row["url"], "status": row["status"], "ms": row["response_ms"],
                        "words": row["words"], "canonical": row["canonical"]}
                       for row in crawl["pages"][:12]]
        crawl_html = (f"<h2>Live technical crawl</h2><p class='stamp'>Source: {safe(crawl['source'])} · "
                      f"Retrieved {safe(crawl['retrieved_at'])} · scope: {crawl['page_count']} pages, robots-aware, "
                      f"rendered pages: {crawl['rendered']}.</p>"
                      f"<div class='notice'><b>Alert URL:</b> HTTP {safe(str(target.get('status')))} · "
                      f"{safe(str(target.get('response_ms')))} ms from this audit machine · "
                      f"{safe(str(target.get('words')))} raw HTML words · H1 count {safe(str(target.get('h1_count')))}. "
                      f"Declared canonical: {safe(str(target.get('canonical')))}. The response redirected the crawl to "
                      f"{safe(crawl['start'])}. This is a point-in-time lab crawl, not field Core Web Vitals data.</div>"
                      + table(crawl_findings, ('Finding', 'Pages affected in this crawl', 'Recommended action'),
                             ('issue', 'pages', 'recommendation'))
                      + "<h3>Pages observed</h3>"
                      + table(crawl_pages, ('URL', 'HTTP', 'Response ms', 'Raw words', 'Canonical'),
                              ('url', 'status', 'ms', 'words', 'canonical')))
    cwv_trend = report["technical"]["cwv"].get("trend", [])
    cwv_trend_html = ""
    if cwv_trend:
        chart_width, chart_height, chart_pad = 680, 190, 22
        maximum = max((item["poor"] for item in cwv_trend), default=1) or 1
        points = []
        for index, item in enumerate(cwv_trend):
            x = chart_pad if len(cwv_trend) < 2 else chart_pad + index * (chart_width - chart_pad * 2) / (len(cwv_trend) - 1)
            y = chart_height - chart_pad - item["poor"] * (chart_height - chart_pad * 2) / maximum
            points.append((x, y, item))
        polyline = " ".join(f"{x:.1f},{y:.1f}" for x, y, _ in points)
        dots = "".join(f"<circle cx='{x:.1f}' cy='{y:.1f}' r='4'><title>{safe(str(item['date']))}: {item['poor']} poor URLs</title></circle>"
                       for x, y, item in points if item is points[0][2] or item is points[-1][2])
        cwv_trend_html = (f"<h3>Poor mobile Core Web Vitals URLs by day</h3><svg class='cwv-trend' viewBox='0 0 {chart_width} {chart_height}' role='img' aria-label='Poor mobile URLs from {safe(cwv_trend[0]['date'])} to {safe(cwv_trend[-1]['date'])}'>"
                          f"<line x1='{chart_pad}' y1='{chart_pad}' x2='{chart_width-chart_pad}' y2='{chart_pad}'/><line x1='{chart_pad}' y1='{chart_height-chart_pad}' x2='{chart_width-chart_pad}' y2='{chart_height-chart_pad}'/>"
                          f"<polyline points='{polyline}'/>{dots}</svg><p class='small'>Source: Chart.csv · {len(cwv_trend)} daily observations; no values interpolated.</p>")
    if crawl and crawl.get("status") == "complete":
        crawlability_note = (f"A {crawl['page_count']}-page read-only crawl fetched robots.txt ({'OK' if crawl['robots_ok'] else 'not confirmed'}) "
                             f"and a sitemap ({'OK' if crawl['sitemap_ok'] else 'not confirmed'}). This sample does not prove full sitemap coverage or Google indexing. "
                             "Google indexing status and exclusion reasons remain Data unavailable because no URL Inspection export was supplied.")
    else:
        crawlability_note = "Google indexing status, URL exclusion reasons, and live robots/sitemap availability are Data unavailable because no URL Inspection export or live crawl artifact was supplied."
    return f'''<!doctype html><html lang="en"><meta charset="utf-8"><title>{safe(report['title'])}</title>
<style>
@page{{size:A4;margin:16mm}}*{{box-sizing:border-box}}body{{font:10pt/1.5 Arial,sans-serif;color:#142222;margin:0}}header{{background:#102b28;color:#fff;border-radius:16px;padding:30px;margin-bottom:22px}}header small{{color:#a7e3cd;text-transform:uppercase;letter-spacing:.14em}}h1{{font-size:30pt;line-height:1.12;margin:12px 0}}h2{{font-size:19pt;color:#123b34;margin:28px 0 8px;border-bottom:2px solid #c9e4d9;padding-bottom:5px}}h3{{font-size:12pt;margin:8px 0}}p{{margin:5px 0 10px}}.stamp{{font-size:9pt;color:#42605b}}.grid{{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:15px 0}}.metric,.card,.opportunity,.week{{border:1px solid #d5e3de;border-radius:11px;padding:13px;break-inside:avoid}}.metric strong{{display:block;font-size:23pt;color:#14745d}}.tag{{display:inline-block;background:#e7f5ef;border-radius:20px;padding:4px 9px;margin:2px;font-size:8pt}}.notice{{background:#fff4dc;border-left:4px solid #d18a14;padding:12px;margin:12px 0}}.danger{{background:#fdece9;border-left:4px solid #be4939;padding:12px;margin:12px 0}}.table-wrap{{overflow:visible}}table{{border-collapse:collapse;width:100%;font-size:8pt}}th,td{{border-bottom:1px solid #dce7e3;text-align:left;padding:6px;vertical-align:top;overflow-wrap:anywhere}}th{{background:#edf5f1}}.table-wrap tr{{break-inside:avoid}}.opportunity{{margin:8px 0}}.opportunity> b{{color:#13775e}}.week{{margin:9px 0}}.week span{{font-size:8pt;color:#14745d;font-weight:bold;letter-spacing:.08em}}ul{{padding-left:18px}}li{{margin:4px 0}}.chart{{display:flex;align-items:end;gap:3px;height:130px;border-bottom:1px solid #526e68;padding:8px 4px}}.bar{{flex:1;background:#4eb18f;min-width:4px;position:relative}}.bar i{{position:absolute;bottom:-18px;left:0;font-size:5pt;font-style:normal;white-space:nowrap;transform:rotate(-45deg);transform-origin:top left}}.cwv-trend{{width:100%;height:180px;margin:10px 0}}.cwv-trend line{{stroke:#ccd9d4;stroke-dasharray:4 5}}.cwv-trend polyline{{fill:none;stroke:#19866b;stroke-width:3;stroke-linejoin:round;stroke-linecap:round}}.cwv-trend circle{{fill:#65c9a7}}.small{{font-size:8pt;color:#536964}}section{{break-inside:auto}}.sources{{font-size:8pt}}.page-break{{break-before:page}}a{{color:#146c5a;text-decoration:none}}
</style><body><header><small>Examtice · SEO & Growth Review</small><h1>{safe(report['title'])}</h1><p>Prepare. Practise. Excel!</p><p>Evidence snapshot as of {safe(report['as_of'])} · Search Console period: {safe(report['period']['label'])} · {safe(report['filters'].get('Device','device unavailable'))} / {safe(report['filters'].get('Search type','search type unavailable'))}</p></header>
<h2>Executive summary</h2><p>Examtice has measurable search visibility in the supplied short-window export. Treat these figures as a baseline snapshot, not a forecast or exact live ranking report.</p><div class="grid"><div class="metric"><strong>{totals['clicks']:,}</strong>Clicks · device aggregate</div><div class="metric"><strong>{totals['impressions']:,}</strong>Impressions · device aggregate</div><div class="metric"><strong>{totals['ctr']*100:.2f}%</strong>CTR · device aggregate</div><div class="metric"><strong>{safe(str(cwv.get('Poor','Unavailable')))}</strong>Poor CWV URLs · {safe(str(cwv.get('Date','date unavailable')))}</div><div class="metric"><strong>{len(report['performance']['top_queries']):,}</strong>Top query rows shown</div><div class="metric"><strong>Unavailable</strong>Exact ranks / backlinks</div></div>
<div class="notice"><b>Coverage caveat:</b> query export totals ({report['performance']['query_export']['clicks']:,} clicks / {report['performance']['query_export']['impressions']:,} impressions) do not reconcile with device totals; page exports also differ. Device totals are the snapshot baseline. Query rows are incomplete and query-to-page attribution is not inferred.</div>
<h2>Current search snapshot</h2><p class="stamp">Source: Queries.csv, Pages.csv, Devices.csv, Countries.csv. Retrieved {safe(report['retrieved_at'])}. Position values below are Search Console period averages.</p><h3>Observed striking-distance query rows</h3>{table(query_table,('Query','Clicks','Impressions','CTR','Avg position'),('query','clicks','impressions','ctr','avg position'))}<h3>Top pages by clicks in the export</h3>{table(page_rows,('Page path','Clicks','Impressions','CTR','Avg position'),('page','clicks','impressions','ctr','position'))}
<h2>Live alert triage actions</h2>{alert_html}
{crawl_html}
<div class="page-break"></div><h2>Technical and indexing findings</h2><p>Mobile Core Web Vitals chart covers {safe(str(report['technical']['cwv']['start'].get('Date','unavailable')))} to {safe(str(report['technical']['cwv']['latest'].get('Date','unavailable')))}; GSC export labels mobile in Metadata.csv.</p><div class="grid"><div class="metric"><strong>{safe(str(cwv.get('Poor','Unavailable')))}</strong>Poor URLs</div><div class="metric"><strong>{safe(str(cwv.get('Need improvement','Unavailable')))}</strong>Need improvement</div><div class="metric"><strong>{safe(str(cwv.get('Good','Unavailable')))}</strong>Good URLs</div></div>{cwv_trend_html}<div class="danger"><b>Indexing and crawl coverage:</b> {safe(crawlability_note)}</div><h3>GSC target-page internal links (sample)</h3>{table([{'page':x.get('url',''),'links':x.get('links','')} for x in report['technical']['internal_links']['top'][:12]],('Target page','Internal links'),('page','links'))}<p class="small">These are exported target-page counts. They do not replace a fresh crawl and do not prove page depth, orphan status, or link quality.</p>
<h2>Examtice vs Myschool</h2><div class="card"><h3>myschool.ng · public product observations</h3><p>Myschool’s public JAMB CBT page describes exam-style practice, subject selection and timed/mock modes, alongside topic video lessons. Its public home result also surfaces syllabus, past-question, Q&amp;A and paid-access offerings.</p><p><b>Strategic opening:</b> compete with an original, transparent readiness test, useful subject/year practice pages, answer explanations, and clear opt-in follow-up. Do not reuse its text or imply access to its audience or data.</p><p class="small">Source pages: <a href="https://myschool.ng/classroom/exam/jamb">myschool.ng/classroom/exam/jamb</a> and <a href="https://myschool.ng/">myschool.ng</a>. Retrieved {safe(report['retrieved_at'])}. Search result observations are not competitor ranking or traffic measurements.</p></div><div class="notice"><b>myschool.org:</b> not verified as the Nigerian exam-prep competitor. Search results reviewed point to a U.S. school portal. Kept separate; no competitive metrics inferred.</div><p><b>Keyword overlap, top-10 gaps, volumes, difficulty, backlinks, SERP features:</b> Data unavailable. No licensed SERP/backlink provider or competitor GSC access is connected.</p>
<h2>Opportunity map</h2>{opportunities_html}
<div class="page-break"></div><h2>Three-month implementation roadmap</h2>{roadmap_html}<h2>Baseline and operating targets</h2><p><b>Targets are implementation targets, not predictions.</b></p><ul>{target_lines}</ul><p>Numeric impression, click and signup growth targets are deferred until comparable 28-day / 3-month GSC data and first-party lead measurement exist.</p>
<h2>Data gaps and next actions</h2><ul>{gaps_html}</ul><h2>Provenance</h2><ul class="sources">{sources_html}</ul><p class="small">Source timestamps identify the supplied dataset/retrieval date. This report has not verified a Search Console domain property directly. No publish action was run. Competitor pages were inspected for high-level patterns only; no content was copied.</p></body></html>'''


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input_dir", type=Path, help="Directory containing the supplied CSV exports")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    if not args.input_dir.is_dir():
        parser.error("input_dir must be an existing folder")
    output_dir = args.output_dir.expanduser().resolve()
    if output_dir == ROOT or ROOT in output_dir.parents:
        parser.error("Report output must stay outside the public repository. Use the private default or a directory outside the repository.")
    report = build_report(args.input_dir, output_dir / "examtice-live-crawl-2026-12-18.json")
    output_dir.mkdir(parents=True, exist_ok=True)
    json_path = output_dir / "examtice-seo-report.json"
    html_path = output_dir / "examtice-seo-report.html"
    pdf_path = output_dir / "Examtice SEO Ranking & Growth Report.pdf"
    json_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    html_path.write_text(build_html(report), encoding="utf-8")
    renderer = ROOT / "scripts" / "print-report-pdf.mjs"
    subprocess.run(["node", str(renderer), str(html_path), str(pdf_path)], cwd=ROOT, check=True)
    print(f"Report data: {json_path}\nReport PDF: {pdf_path}\nAs of: {STAMP}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
