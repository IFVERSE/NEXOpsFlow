"""In-memory analyzer for a directory-preserving bundle of GSC exports."""
from __future__ import annotations

import csv
import io
import math
import re
import zipfile
from collections import Counter
from urllib.parse import urlsplit
from xml.etree import ElementTree
from ..product import PRODUCT_HOSTS, NON_PRODUCTION_HOSTS

MAX_FILES = 80
MAX_UNCOMPRESSED = 8 * 1024 * 1024
MAX_CSV_ROWS = 10_000
SITE_HOSTS = PRODUCT_HOSTS
LINK_HOSTS = SITE_HOSTS | NON_PRODUCTION_HOSTS


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.casefold()).strip()


def _number(value: str) -> float:
    number = float(value.replace(",", "").replace("%", "").strip())
    if not math.isfinite(number) or number < 0:
        raise ValueError("invalid metric")
    return number / 100 if "%" in value else number


def _read_csv(data: bytes) -> tuple[list[dict[str, str]], dict[str, str]]:
    text = data.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        return [], {}
    columns = {_key(header): header for header in reader.fieldnames if header}
    rows = list(reader)
    if len(rows) > MAX_CSV_ROWS:
        raise ValueError("CSV row limit exceeded")
    return rows, columns


def _col(columns: dict[str, str], *names: str) -> str | None:
    wanted = {_key(name) for name in names}
    return next((actual for normal, actual in columns.items() if normal in wanted), None)


def _metrics(rows: list[dict[str, str]], columns: dict[str, str], dimension: str) -> list[dict]:
    plural = "queries" if dimension == "Query" else "pages"
    d = _col(columns, dimension, "Top " + dimension.lower(), "Top " + plural)
    clicks, impressions = _col(columns, "Clicks"), _col(columns, "Impressions")
    position = _col(columns, "Position", "Average position", "Position (average)")
    if not all((d, clicks, impressions, position)):
        return []
    result = []
    for row in rows:
        label = (row.get(d) or "").strip()
        if not label:
            continue
        c, i, p = _number(row.get(clicks, "")), _number(row.get(impressions, "")), _number(row.get(position, ""))
        if c > i or p < 1:
            raise ValueError("inconsistent Search Console metrics")
        result.append({"value": label, "clicks": c, "impressions": i, "ctr": c / i if i else 0, "position": p})
    return result


def _host(url: str) -> str | None:
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        return host if parts.scheme in ("http", "https") and host in SITE_HOSTS else None
    except ValueError:
        return None


def _path(url: str) -> str | None:
    host = _host(url)
    if not host:
        return None
    parts = urlsplit(url)
    return (parts.path.rstrip("/") or "/").lower()


def _host_any(url: str) -> str | None:
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        return host if parts.scheme in ("http", "https") and host in LINK_HOSTS else None
    except ValueError:
        return None


def _sitemap(data: bytes) -> set[str]:
    if len(data) > 2 * 1024 * 1024 or b"<!DOCTYPE" in data.upper() or b"<!ENTITY" in data.upper():
        raise ValueError("sitemap XML exceeds the safe size or entity policy")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError as error:
        raise ValueError("invalid sitemap XML") from error
    return {path for loc in root.iter() if loc.tag.rsplit("}", 1)[-1] == "loc"
            for path in [_path((loc.text or "").strip())] if path}


def analyze_bundle(raw: bytes) -> dict:
    """Read a ZIP with original export directory names; return aggregate findings only."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(raw))
    except (zipfile.BadZipFile, OSError):
        raise ValueError("upload a valid ZIP archive") from None
    infos = [item for item in archive.infolist() if not item.is_dir()]
    if len(infos) > MAX_FILES or sum(item.file_size for item in infos) > MAX_UNCOMPRESSED:
        raise ValueError("archive exceeds file or expanded-size limits")
    paths: list[tuple[str, bytes]] = []
    for item in infos:
        name = item.filename.replace("\\", "/")
        if name.startswith("/") or any(part in ("", ".", "..") for part in name.split("/")[:-1]):
            raise ValueError("unsafe archive path")
        if item.file_size > MAX_UNCOMPRESSED:
            raise ValueError("archive member too large")
        paths.append((name.casefold(), archive.read(item)))

    query_rows, page_rows = [], []
    chart_clicks = chart_impressions = 0.0
    chart_rows = 0
    issue_counts: Counter[str] = Counter()
    crawl_distributions: dict[str, dict[str, float]] = {"file_type": {}, "googlebot_type": {}, "purpose": {}, "response": {}}
    cwv_counts: Counter[str] = Counter()
    hosts: Counter[str] = Counter()
    ai_summary = None
    crawl_summary = None
    sitemap_paths: set[str] = set()
    date_labels: set[str] = set()
    filters: dict[str, str] = {}
    empty_exports: list[str] = []
    index_issue = None
    linking_pages: set[str] = set()
    link_targets: Counter[str] = Counter()
    index_urls: Counter[str] = Counter()
    index_issue = None
    coverage_found = crawl_found = cwv_found = False
    for name, data in paths:
        leaf = name.rsplit("/", 1)[-1]
        # The supplied sitemap source was named sitemap.txt.txt despite containing XML.
        if "sitemap" in leaf and data.lstrip().startswith(b"<"):
            sitemap_paths |= _sitemap(data)
            continue
        if not leaf.endswith(".csv"):
            continue
        rows, columns = _read_csv(data)
        normalized = _key(name)
        if not rows:
            empty_exports.append(leaf)
            continue
        if leaf == "filters.csv":
            field_col = _col(columns, "Filter")
            value_col = _col(columns, "Value")
            if field_col and value_col:
                filters.update({(row.get(field_col) or "").strip(): (row.get(value_col) or "").strip()
                                for row in rows if row.get(field_col)})
            continue
        if leaf == "metadata.csv":
            field_col, value_col = _col(columns, "Property"), _col(columns, "Value")
            if field_col and value_col:
                index_issue = next(((row.get(value_col) or "").strip() for row in rows
                                    if (row.get(field_col) or "").strip().casefold() == "issue"), None)
            continue
        for row in rows[:1]:
            for key, value in row.items():
                if key and value and any(token in _key(key) for token in ("date", "period", "filter")):
                    date_labels.add(f"{key.strip()}: {value.strip()}")
        if _metrics(rows, columns, "Query"):
            query_rows.extend(_metrics(rows, columns, "Query"))
        elif _metrics(rows, columns, "Page"):
            page_rows.extend(_metrics(rows, columns, "Page"))
        elif _col(columns, "Reason") and _col(columns, "Pages"):
            issue = _col(columns, "Reason")
            count = _col(columns, "Pages")
            coverage_found = True
            for row in rows:
                label = (row.get(issue) or "").strip()
                if label:
                    issue_counts[label] += _number(row.get(count, "0"))
        elif _col(columns, "Target page") and _col(columns, "Internal links"):
            target_col, count_col = _col(columns, "Target page"), _col(columns, "Internal links")
            for row in rows:
                target = (row.get(target_col) or "").strip()
                host = _host_any(target)
                if host:
                    link_targets[host] += _number(row.get(count_col, "0"))
        elif _col(columns, "Linking page") and _col(columns, "Last crawled"):
            source_col = _col(columns, "Linking page")
            linking_pages.update((row.get(source_col) or "").strip() for row in rows if row.get(source_col))
        elif _col(columns, "URL") and _col(columns, "Last crawled"):
            url_col = _col(columns, "URL")
            for row in rows:
                host = _host_any((row.get(url_col) or "").strip())
                if host:
                    index_urls[host] += 1
        elif _col(columns, "Issue") and _col(columns, "Source") and _col(columns, "Pages"):
            issue, count = _col(columns, "Issue"), _col(columns, "Pages")
            coverage_found = True
            for row in rows:
                label = (row.get(issue) or "").strip()
                if label:
                    issue_counts[label] += _number(row.get(count, "0"))
        elif "performance on search" in normalized or "performance-on-search" in normalized:
            if any(token in normalized for token in ("generative", "ai features", "ai overview")):
                # Preserve selected-page nature of the supplied filtered export; never pool it as property-wide.
                dims = _col(columns, "Page", "Top pages")
                clicks = _col(columns, "Last 7 days Clicks", "Clicks")
                impressions = _col(columns, "Last 7 days Impressions", "Impressions")
                prev_clicks = _col(columns, "Previous 7 days Clicks")
                prev_impressions = _col(columns, "Previous 7 days Impressions")
                ctr = _col(columns, "Last 7 days CTR", "CTR")
                if dims and clicks and impressions:
                    selected = rows[0]
                    ai_summary = {"scope": "filtered export; not property-wide", "rows": len(rows),
                                  "page": (selected.get(dims) or "").strip(),
                                  "last_7_days_clicks": _number(selected[clicks]),
                                  "last_7_days_impressions": _number(selected[impressions]),
                                  "last_7_days_ctr": _number(selected[ctr]) if ctr else None,
                                  "previous_7_days_clicks": _number(selected[prev_clicks]) if prev_clicks else None,
                                  "previous_7_days_impressions": _number(selected[prev_impressions]) if prev_impressions else None}
            else:
                if leaf == "chart.csv":
                    clicks, impressions = _col(columns, "Clicks"), _col(columns, "Impressions")
                    if clicks and impressions:
                        chart_clicks += sum(_number(row[clicks]) for row in rows)
                        chart_impressions += sum(_number(row[impressions]) for row in rows)
                        chart_rows += len(rows)
                else:
                    query_rows.extend(_metrics(rows, columns, "Query"))
                    page_rows.extend(_metrics(rows, columns, "Page"))
        elif "coverage" in normalized:
            coverage_found = True
            issue = _col(columns, "Issue", "Reason", "Status", "Indexing status", "Page indexing reason")
            count = _col(columns, "URLs", "Pages", "Count", "Number of pages", "Affected pages")
            if issue:
                for row in rows:
                    label = (row.get(issue) or "").strip()
                    if label:
                        issue_counts[label] += _number(row.get(count, "1")) if count else 1
        elif "crawl stats" in normalized or "crawl-stats" in normalized:
            crawl_found = True
            if "summary crawl stats chart" in normalized:
                date_col = _col(columns, "Date")
                requests_col = _col(columns, "Total crawl requests")
                bytes_col = _col(columns, "Total download size (Bytes)", "Total download size")
                latency_col = _col(columns, "Average response time (ms)", "Average response time")
                if date_col and requests_col and rows:
                    latest = max(rows, key=lambda row: row.get(date_col, ""))
                    crawl_summary = {"start_date": min(row.get(date_col, "") for row in rows),
                                     "end_date": max(row.get(date_col, "") for row in rows),
                                     "daily_rows": len(rows),
                                     "total_requests": round(sum(_number(row[requests_col]) for row in rows)),
                                     "latest_date": latest.get(date_col, ""),
                                     "latest_requests": round(_number(latest[requests_col])),
                                     "latest_download_bytes": round(_number(latest[bytes_col])) if bytes_col else None,
                                     "latest_avg_response_ms": _number(latest[latency_col]) if latency_col else None}
                continue
            for row in rows:
                # Aggregate known GSC tables without treating the table's label as a metric.
                label_col = _col(columns, "Response", "Host", "File type", "Googlebot type", "Purpose")
                metric_col = _col(columns, "Crawl requests", "Requests", "Request count", "Count", "URLs")
                ratio_col = _col(columns, "Total requests ratio")
                if label_col:
                    label = (row.get(label_col) or "").strip()
                    if label:
                        if "host" in normalized:
                            hosts[label] += _number(row.get(metric_col, "0")) if metric_col else 0
                        elif ratio_col:
                            category = next((key for token, key in (("file type", "file_type"),
                                ("googlebot type", "googlebot_type"), ("purpose", "purpose"), ("response", "response"))
                                if token in normalized), "")
                            if category:
                                crawl_distributions[category][label] = _number(row[ratio_col])
                        else:
                            crawl_distributions.setdefault("other", {})[label] = _number(row.get(metric_col, "0")) if metric_col else 0
        elif "core-web-vitals" in normalized or "core web vitals" in normalized or "web-vitals" in normalized:
            cwv_found = True
            for row in rows:
                label_col = _col(columns, "Status", "Issue", "Metric", "Device")
                count_col = _col(columns, "URLs", "Affected URLs", "Count", "Number of URLs")
                if label_col:
                    label = (row.get(label_col) or "").strip()
                    if label:
                        cwv_counts[label] += _number(row.get(count_col, "1")) if count_col else 1

    if not query_rows and not page_rows and not issue_counts and not index_urls:
        raise ValueError("ZIP must include GSC performance query or page CSV exports")
    # Keep only in-scope pages; operator notes and competitor observations are never treated as GSC evidence.
    pages = [row for row in page_rows if _host(row["value"])]
    excluded_long_queries = sum(1 for row in query_rows if len(row["value"]) > 256)
    queries = [row for row in query_rows if len(row["value"]) <= 256]
    query_clicks = sum(r["clicks"] for r in queries)
    query_impressions = sum(r["impressions"] for r in queries)
    query_position = (sum(r["position"] * r["impressions"] for r in queries) / query_impressions
                      if query_impressions else None)
    striking_queries = sorted((r for r in queries if r["impressions"] >= 30 and 4 <= r["position"] <= 15),
                             key=lambda x: (-x["impressions"], x["position"]))[:100]
    low_ctr_queries = [r for r in striking_queries if r["ctr"] < 0.01]
    striking_pages = sorted((r for r in pages if r["impressions"] >= 100 and 4 <= r["position"] <= 15),
                            key=lambda x: (-x["impressions"], x["position"]))[:100]
    low_ctr_pages = [r for r in striking_pages if r["ctr"] < 0.01]
    top_pages = sorted(pages, key=lambda x: (-x["clicks"], -x["impressions"]))[:20]
    missing_paths: set[str] = set()
    missing_from_sitemap = []
    if sitemap_paths:
        for row in striking_pages:
            path = _path(row["value"])
            if path and path not in sitemap_paths and path not in missing_paths:
                missing_from_sitemap.append(row["value"])
                missing_paths.add(path)
                if len(missing_from_sitemap) == 50:
                    break
    groups = Counter()
    for row in queries:
        q = row["value"].casefold()
        for category, terms in {
            "INEC and recruitment exams": ("inec", "dssc", "recruitment exercise"),
            "UTME and JAMB": ("jamb", "utme", "matriculation", "admission"),
            "WAEC and NECO": ("waec", "neco"),
            "Scholarships": ("scholarship", "bursary"),
            "Admissions and school fees": ("school fees", "admission", "unidel", "fud "),
        }.items():
            if any(term in q for term in terms):
                groups[category] += row["impressions"]
    return {
        "evidence_label": "Uploaded Search Console exports; not live-verified",
        "performance": {"query_rows": len(queries), "excluded_long_queries": excluded_long_queries, "page_rows": len(pages),
                        "query_totals": {"clicks": round(query_clicks), "impressions": round(query_impressions),
                                         "ctr": query_clicks / query_impressions if query_impressions else None,
                                         "impression_weighted_position": query_position},
                        "property_totals": {"clicks": round(chart_clicks), "impressions": round(chart_impressions),
                                            "ctr": chart_clicks / chart_impressions if chart_impressions else 0,
                                            "chart_days": chart_rows} if chart_rows else None,
                        "top_pages_by_clicks": top_pages,
                        "striking_distance_queries": striking_queries,
                        "low_ctr_queries_below_1_percent": low_ctr_queries,
                        "striking_distance_pages": striking_pages,
                        "low_ctr_pages_below_1_percent": low_ctr_pages,
                        "query_impressions_by_topic_pattern": dict(groups)},
        "sitemap": {"urls": len(sitemap_paths), "striking_distance_pages_missing": missing_from_sitemap,
                    "comparison_note": "Paths normalized across apex and www; sitemap file is an uploaded snapshot."},
        "technical": {"coverage_issue_counts": dict(issue_counts), "crawl_distributions": crawl_distributions,
                       "crawl_requests_by_host": dict(hosts), "core_web_vitals_counts": dict(cwv_counts),
                       "indexing_urls_by_host": dict(index_urls),
                       "internal_link_targets_by_host": {host: round(count) for host, count in link_targets.items()},
                       "latest_linking_pages": len(linking_pages), "index_issue": index_issue,
                       "indexing_examples_by_host": dict(index_urls),
                       "crawl_summary": crawl_summary,
                       "coverage_export_found": coverage_found, "crawl_export_found": crawl_found, "cwv_export_found": cwv_found},
        "generative_search": ai_summary,
        "limitations": ["Separate GSC query and page exports do not establish query-to-page attribution.",
                        "Trend velocity and competition ease are unavailable from these exports; no universal weighted score is inferred.",
                        "Coverage issue summaries do not identify affected URLs, so technical issues cannot be joined to sitemap pages.",
                        "Uploaded exports and sitemap are not live checks; validate changes with Search Console and a fresh crawl."],
        "source_metadata": sorted(date_labels)[:30],
        "filters": filters,
        "empty_exports": sorted(set(empty_exports)),
        "scope_note": "Export sections remain separate. Empty files mean no data in that export; no performance totals are inferred from them.",
    }
