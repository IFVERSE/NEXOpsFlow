#!/usr/bin/env python3
"""
Examtice sitemap audit: fetches every URL in sitemap.xml ONE AFTER THE OTHER
and checks SEO / AEO / GEO signals. Standard library only.

Usage:
    python examtice_audit.py sitemap.xml
    python examtice_audit.py https://www.examtice.com/sitemap.xml

Outputs: examtice_audit.csv (open in Excel/Sheets) + a printed summary.
Run it from your own machine (Abuja is fine) - it makes 1 request per URL,
plus robots.txt and llms.txt.
"""
import csv
import json
import re
import argparse
import time
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

UA = "Mozilla/5.0 (compatible; ExamticeAudit/1.0)"
NS = {"sm": "http://www.sitemaps.org/schemas/sitemap/0.9"}


def fetch(url, ua=UA, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": ua})
    t0 = time.monotonic()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", errors="replace")
            return r.status, r.geturl(), r.headers, body, time.monotonic() - t0
    except urllib.error.HTTPError as e:
        return e.code, e.geturl(), e.headers, "", time.monotonic() - t0
    except (OSError, ValueError) as e:
        return 0, url, {}, str(e), time.monotonic() - t0


class Page(HTMLParser):
    def __init__(self, url):
        super().__init__()
        self.url = url
        self._in_body = False
        self.title = ""
        self._in_title = False
        self.meta = {}
        self.canonicals = []
        self.h1 = []
        self.h2 = 0
        self._in_h1 = False
        self.jsonld = []
        self._in_jsonld = False
        self.imgs = 0
        self.imgs_no_alt = 0
        self.links = 0
        self.lang = ""
        self.text = []
        self._skip = 0

    def handle_starttag(self, tag, attrs):
        a = {key: value or "" for key, value in attrs}
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "body":
            self._in_body = True
        elif tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = a.get("name") or a.get("property")
            if key:
                key = key.lower()
                value = a.get("content", "").strip()
                if key in ("robots", "googlebot", "bingbot") and key in self.meta:
                    value = self.meta[key] + ", " + value
                self.meta[key] = value
        elif tag == "link" and "canonical" in a.get("rel", "").lower().split():
            self.canonicals.append(a.get("href", "").strip())
        elif tag == "h1":
            self._in_h1 = True
            self.h1.append("")
        elif tag == "h2":
            self.h2 += 1
        elif tag == "script":
            if a.get("type") == "application/ld+json":
                self._in_jsonld = True
                self.jsonld.append("")
            else:
                self._skip += 1
        elif tag in ("style", "template", "noscript"):
            self._skip += 1
        elif tag == "img":
            self.imgs += 1
            if "alt" not in a:
                self.imgs_no_alt += 1
        elif tag == "a" and a.get("href") and not a["href"].startswith("#"):
            try:
                target = urlsplit(urljoin(self.url, a["href"]))
            except ValueError:
                return
            if target.scheme in ("http", "https") and target.netloc == urlsplit(self.url).netloc:
                self.links += 1

    def handle_endtag(self, tag):
        if tag == "body":
            self._in_body = False
        elif tag == "title":
            self._in_title = False
        elif tag == "h1":
            self._in_h1 = False
        elif tag == "script":
            if self._in_jsonld:
                self._in_jsonld = False
            elif self._skip:
                self._skip -= 1
        elif tag in ("style", "template", "noscript") and self._skip:
            self._skip -= 1

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        if self._in_h1 and self.h1:
            self.h1[-1] += data
        if self._in_jsonld and self.jsonld:
            self.jsonld[-1] += data
        if self._in_body and not self._skip and not self._in_jsonld:
            self.text.append(data)


def schema_types(blocks):
    types = set()

    def walk(o):
        if isinstance(o, dict):
            t = o.get("@type")
            if isinstance(t, str):
                types.add(t)
            elif isinstance(t, list):
                types.update(x for x in t if isinstance(x, str))
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    for b in blocks:
        try:
            walk(json.loads(b))
        except (ValueError, RecursionError):
            types.add("INVALID_JSON_LD")
    return sorted(types)


def load_urls(src):
    if src.startswith(("https://", "http://")):
        status, _, _, body, _ = fetch(src)
        if status != 200:
            raise ValueError(f"Sitemap fetch failed ({status or body})")
    else:
        body = Path(src).read_bytes()
    root = ET.fromstring(body)
    if root.tag != f"{{{NS['sm']}}}urlset":
        raise ValueError("Expected a sitemap URL set. Supply an individual sitemap XML file.")
    out = []
    for u in root.findall("sm:url", NS):
        loc = (u.findtext("sm:loc", namespaces=NS) or "").strip()
        parsed = urlsplit(loc)
        if parsed.scheme not in ("https", "http") or not parsed.hostname or parsed.username or parsed.fragment:
            raise ValueError(f"Invalid sitemap URL {loc!r}")
        out.append(
            (
                loc,
                u.findtext("sm:lastmod", namespaces=NS) or "",
            )
        )
    if not out or len({url for url, _ in out}) != len(out):
        raise ValueError("The sitemap must contain unique URLs and at least one entry.")
    if len({urlsplit(url).netloc for url, _ in out}) != 1:
        raise ValueError("The sitemap must contain URLs on one host.")
    return out


def audit(url, lastmod):
    status, final, headers, body, secs = fetch(url)
    row = {
        "url": url,
        "status": status,
        "redirected_to": final if final != url else "",
        "seconds": round(secs, 2),
        "lastmod_in_sitemap": lastmod,
        "x_robots_tag": ", ".join(headers.get_all("X-Robots-Tag", [])) if headers else "",
    }
    issues = []
    notes = []
    if final != url:
        issues.append("sitemap URL redirects")
    if status != 200:
        issues.append(f"HTTP {status}" if status else f"request failed ({body})")
        row["issues"] = "; ".join(issues)
        return row
    if headers.get_content_type() not in ("text/html", "application/xhtml+xml"):
        issues.append("unexpected page content type")
        row["issues"] = "; ".join(issues)
        return row
    p = Page(final)
    p.feed(body)
    p.close()
    text = re.sub(r"\s+", " ", " ".join(p.text)).strip()
    words = len(text.split())
    desc = p.meta.get("description", "")
    types = schema_types(p.jsonld)
    row.update(
        {
            "title": p.title.strip(),
            "title_len": len(p.title.strip()),
            "meta_description_len": len(desc),
        "canonical": " | ".join(p.canonicals),
            "robots_meta": p.meta.get("robots", ""),
            "h1_count": len(p.h1),
            "h1": " | ".join(h.strip() for h in p.h1),
            "h2_count": p.h2,
            "words_in_html": words,
            "internal_links": p.links,
            "images": p.imgs,
            "images_missing_alt": p.imgs_no_alt,
            "lang": p.lang,
            "og_title": bool(p.meta.get("og:title")),
            "og_image": bool(p.meta.get("og:image")),
            "twitter_card": bool(p.meta.get("twitter:card")),
            "schema_types": ", ".join(types),
        }
    )
    # --- checks ---
    if not p.title.strip():
        issues.append("missing <title>")
    elif not 30 <= len(p.title.strip()) <= 60:
        notes.append(f"title length {len(p.title.strip())} (target 30–60)")
    if not desc:
        issues.append("missing meta description")
    elif not 120 <= len(desc) <= 155:
        notes.append(f"meta description length {len(desc)} (target 120–155)")
    if len(p.canonicals) > 1:
        issues.append("multiple canonicals")
    elif not p.canonicals or not p.canonicals[0]:
        issues.append("missing canonical")
    elif p.canonicals[0] != url:
        issues.append("canonical differs from absolute sitemap URL")
    for agent in ("robots", "googlebot", "bingbot"):
        if re.search(r"\b(?:noindex|none)\b", p.meta.get(agent, ""), re.I):
            issues.append(f"indexing blocked by {agent} meta")
    if re.search(r"\b(?:noindex|none)\b", row["x_robots_tag"], re.I):
        issues.append("indexing restriction in X-Robots-Tag")
    if re.search(r"\b(?:exam|page) not found\b|^404\b", p.title.strip(), re.I):
        issues.append("possible soft 404")
    if len(p.h1) != 1:
        issues.append(f"H1 count = {len(p.h1)} (should be 1)")
    if words < 300 and urlsplit(url).path.startswith(("/exams/", "/blog/")):
        notes.append(f"review server-rendered copy ({words} body words, target 300 for content pages)")
    if "INVALID_JSON_LD" in types:
        issues.append("invalid JSON-LD")
    elif not types:
        notes.append("no JSON-LD types detected")
    if not row["og_image"]:
        notes.append("missing og:image")
    if p.imgs_no_alt:
        issues.append(f"{p.imgs_no_alt} images without alt")
    if not lastmod:
        notes.append("lastmod omitted; use a verified content modification date")
    if re.search(r"/exams/[0-9a-f]{24}$", url):
        notes.append("database ID URL; migrate when the equivalent slug is live")
    if secs > 1.5:
        notes.append(f"fetch took {secs:.1f}s from this runner (includes body transfer)")
    row["issues"] = "; ".join(issues)
    row["review"] = "; ".join(notes)
    return row


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("sitemap", nargs="?", default="sitemap.xml")
    parser.add_argument("--output", type=Path, default=Path("examtice_audit.csv"))
    args = parser.parse_args()
    try:
        urls = load_urls(args.sitemap)
    except (OSError, ValueError, ET.ParseError) as exc:
        parser.error(str(exc))
    print(f"{len(urls)} URLs found. Testing one after the other...\n")

    origin = re.match(r"https?://[^/]+", urls[0][0]).group(0)
    # site-level checks
    for path in ("/robots.txt", "/llms.txt", "/sitemap.xml", "/terms-of-use",
                 "/exams/6a03134b46e9a202c00bd46e"):
        s, final, headers, b, _ = fetch(origin + path)
        redirected = f" -> {final}" if final != origin + path else ""
        print(f"[site] {path}: HTTP {s}{redirected} ({headers.get('Content-Type', '')})")
        if path == "/robots.txt" and s == 200:
            directives = re.findall(r"^\s*Sitemap:\s*(\S+)", b, re.I | re.M)
            print(f"        declares canonical sitemap: {origin + '/sitemap.xml' in directives}")
        if path == "/sitemap.xml" and s == 200:
            try:
                xml = ET.fromstring(b)
                live_urls = {item.text for item in xml.findall("sm:url/sm:loc", NS)}
                input_urls = {url for url, _ in urls}
                print(f"        URLs: {len(live_urls)} live, {len(input_urls - live_urls)} input-only, "
                      f"{len(live_urls - input_urls)} live-only")
            except ET.ParseError:
                print("        invalid XML response")
        if path.endswith("00bd46e") and s == 200:
            page = Page(final)
            page.feed(b)
            print(f"        title: {page.title.strip()}")
    print()

    rows = []
    for i, (url, lastmod) in enumerate(urls, 1):
        r = audit(url, lastmod)
        rows.append(r)
        flag = "OK " if not r.get("issues") else "FIX"
        print(f"{i:>2}/{len(urls)} [{flag}] {r['status']}  {url}", flush=True)
        if r.get("issues"):
            for it in r["issues"].split("; "):
                print(f"        - {it}")
        if i < len(urls):
            time.sleep(1)

    cols = sorted({k for r in rows for k in r}, key=lambda k: (k != "url", k))
    with args.output.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for row in rows:
            w.writerow({
                key: "'" + value if isinstance(value, str) and value
                and value.lstrip().startswith(("=", "+", "-", "@")) else value
                for key, value in row.items()
            })
    bad = sum(1 for r in rows if r.get("issues"))
    print(f"\n{len(rows) - bad} without flagged issues, {bad} with flagged issues. Saved {args.output}")


if __name__ == "__main__":
    main()
