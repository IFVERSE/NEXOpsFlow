"""Draft fixes. These are PROPOSALS for review; nothing is written to your site or repo."""
from __future__ import annotations
import html
from urllib.parse import urlsplit
from xml.sax.saxutils import escape

def _label(url: str, page: dict) -> str:
    if page.get("h1"):
        return page["h1"][0]
    slug = urlsplit(url).path.rstrip("/").split("/")[-1]
    return slug.replace("-", " ").replace("_", " ").title() or "Home"

def propose(findings: list[dict], crawl: dict) -> list[dict]:
    by = {f["code"]: f["urls"] for f in findings}
    pages, out = crawl["pages"], []
    add = lambda code, target, content, review="": out.append(
        {"code": code, "target": target, "content": content, "review_note": review})

    for url in by.get("missing_title", [])[:25]:
        add("missing_title", url, f"<title>{html.escape(_label(url, pages[url]))}</title>", "Draft from heading/URL; edit for accuracy.")
    for url in by.get("h1", [])[:25]:
        label = _label(url, pages[url])
        add("h1", url, f"<h1>{html.escape(label)}</h1>",
            "Use one descriptive heading. Replace duplicate headings rather than adding a second H1.")
    for url in by.get("missing_description", [])[:25]:
        text = pages[url].get("text", "")
        if len(text) > 60:
            cut = text[:155].rsplit(" ", 1)[0]
            add("missing_description", url, f'<meta name="description" content="{html.escape(cut)}">', "Extracted from page text; rewrite before use.")
    for url in by.get("missing_canonical", [])[:25]:
        add("missing_canonical", url, f'<link rel="canonical" href="{html.escape(url)}">')
    for url in by.get("missing_viewport", [])[:25]:
        add("missing_viewport", url, '<meta name="viewport" content="width=device-width, initial-scale=1">')
    if {"no_sitemap", "not_in_sitemap"} & by.keys():
        urls = sorted(u for u, p in pages.items() if p["status"] == 200 and "title" in p and p.get("final") == u
                      and "noindex" not in p["robots"] + p.get("x_robots", ""))
        urls = sorted(set(urls) | {u for u in crawl["sitemap_urls"] if u.startswith(crawl["origin"] + "/")})
        body = "".join(f"  <url><loc>{escape(u)}</loc></url>\n" for u in urls)
        add("no_sitemap" if "no_sitemap" in by else "not_in_sitemap", crawl["origin"] + "/sitemap.xml",
            f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}</urlset>\n',
            "Remove private or login pages before publishing.")
    if "no_robots" in by:
        add("no_robots", crawl["origin"] + "/robots.txt",
            f"User-agent: *\nAllow: /\nSitemap: {crawl['origin']}/sitemap.xml\n")
    return out
