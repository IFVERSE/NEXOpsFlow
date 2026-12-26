"""Concurrent, polite, robots-aware breadth-first crawler."""
from __future__ import annotations
import asyncio, json
from urllib.parse import urldefrag, urljoin, urlsplit
from urllib.robotparser import RobotFileParser
from bs4 import BeautifulSoup
from .net import UA, fetch
from .render import Renderer
from .ai_crawler_access import analyze as analyze_ai_crawler_access

def normalise(url: str) -> str:
    url = urldefrag(url)[0]
    p = urlsplit(url)
    return p._replace(scheme=p.scheme.lower(), netloc=p.netloc.lower(), path=p.path or "/").geturl()

def parse(url: str, html: str) -> dict:
    s = BeautifulSoup(html, "lxml")
    def meta(name):
        tag = s.find("meta", attrs={"name": name})
        return (tag.get("content") or "").strip() if tag else ""
    canon = s.find("link", rel="canonical")
    schema, bad_json = [], 0
    for sc in s.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(sc.string or "")
        except ValueError:
            bad_json += 1
            continue
        stack = [data]
        while stack:
            x = stack.pop()
            if isinstance(x, list):
                stack += x
            elif isinstance(x, dict):
                t = x.get("@type")
                schema += t if isinstance(t, list) else [t] if t else []
                stack += [v for v in x.values() if isinstance(v, (dict, list))]
    links = [normalise(urljoin(url, a["href"])) for a in s.find_all("a", href=True)
             if not a["href"].startswith(("mailto:", "tel:", "javascript:", "#"))]
    info = {"title": s.title.get_text(strip=True) if s.title else "", "description": meta("description"),
            "robots": meta("robots").lower(), "viewport": meta("viewport"),
            "canonical": urljoin(url, canon.get("href", "")) if canon else "",
            "h1": [h.get_text(" ", strip=True) for h in s.find_all("h1")],
            "headings": [{"level": int(h.name[1]), "text": h.get_text(" ", strip=True)}
                         for h in s.find_all(["h1", "h2", "h3"]) if h.get_text(strip=True)],
            "lang": (s.html.get("lang") or "") if s.html else "",
            "images_missing_alt": sum(1 for i in s.find_all("img") if not i.has_attr("alt")),
            "schema": schema, "bad_jsonld": bad_json, "links": links,
            "scripted": bool(s.find("script", src=True))}
    for t in s(["script", "style", "noscript", "nav", "footer"]):
        t.decompose()
    text = " ".join(s.get_text(" ").split())
    info.update(words=len(text.split()), text=text[:20000], has_root_app=bool(s.select_one("#root,#__next,#app")))
    return info

async def crawl(start: str, max_pages: int = 100, concurrency: int = 5, delay: float = 0.1, fetcher=fetch,
                render: str = "auto", max_rendered: int = 30, renderer=None, *,
                routes=None, sitemap_only=False, include_links=False, discover_maps=True) -> dict:
    """render: auto (only pages that look empty without JavaScript) | always | never"""
    from ..content_gap import robots_aware_fetcher

    if not getattr(fetcher, "__nexops_robots_aware__", False):
        fetcher = robots_aware_fetcher(fetcher)
    start = normalise(start)
    first = await fetcher(start)
    start = normalise(first.url)                    # follow www / https redirects of the entry page
    origin = "{0.scheme}://{0.netloc}".format(urlsplit(start))

    robots = await fetcher(origin + "/robots.txt")
    rp = RobotFileParser()
    rp.parse(robots.text.splitlines() if robots.status == 200 else [])
    ai_crawler_access = analyze_ai_crawler_access(
        robots.text, origin, ["/"], policy_available=robots.status == 200)
    sitemaps = rp.site_maps() or [origin + "/sitemap.xml"]
    sitemap_urls, queue_maps, seen_maps, sitemap_ok = set(), list(sitemaps), set(), False
    if not discover_maps:
        queue_maps.clear()
    failed_maps = []
    while queue_maps and len(seen_maps) < 10:
        sm = queue_maps.pop(0)
        if sm in seen_maps:
            continue
        if urlsplit(sm).netloc != urlsplit(origin).netloc:
            failed_maps.append(sm)
            continue
        seen_maps.add(sm)
        r = await fetcher(sm)
        if r.status != 200 or "<loc>" not in r.text:
            failed_maps.append(sm)
            continue
        sitemap_ok = True
        soup = BeautifulSoup(r.text, "xml")
        locs = [l.get_text(strip=True) for l in soup.find_all("loc")]
        if soup.find("sitemapindex"):
            queue_maps += locs
        else:
            sitemap_urls |= {normalise(u) for u in locs}

    same = lambda u: urlsplit(u).netloc == urlsplit(origin).netloc
    frontier = [start] + sorted(u for u in sitemap_urls if same(u) and u != start)
    if sitemap_only:
        frontier = sorted(u for u in sitemap_urls if same(u))
    if routes is not None:
        frontier = list(dict.fromkeys(origin + path for path in routes))
    seeds = set(frontier)
    seen, pages, disallowed = set(frontier), {}, []
    sem = asyncio.Semaphore(concurrency)
    renderer = renderer or (Renderer(fetcher) if render != "never" else None)
    rendered_count, render_error = 0, None

    async def maybe_render(final_url, page):
        nonlocal rendered_count, render_error
        empty = page["words"] < 50 and (page["has_root_app"] or page["scripted"])
        if not renderer or rendered_count >= max_rendered or not (render == "always" or empty):
            return
        rendered_count += 1
        try:
            after = parse(final_url, await renderer.render(final_url))
        except ImportError:
            render_error = "Playwright is not installed"
        except Exception as e:
            render_error = page["render_error"] = type(e).__name__
        else:
            raw_words, raw_links = page["words"], page["links"]
            page.update(after, rendered=True, raw_words=raw_words)
            page["links"] = list(dict.fromkeys(raw_links + after["links"]))

    async def visit(url):
        if not rp.can_fetch(UA, url):
            disallowed.append(url)
            return []
        async with sem:
            try:
                r = await fetcher(url)
            except PermissionError:
                return []
            except Exception as e:
                pages[url] = {"status": 0, "error": type(e).__name__}
                return []
            await asyncio.sleep(delay)
        page = {"status": r.status, "ms": r.ms, "chain": r.chain, "final": r.url,
                "x_robots": r.headers.get("x-robots-tag", "").lower()}
        if r.status == 200 and "html" in r.headers.get("content-type", "") and same(r.url):
            page.update(parse(r.url, r.text))
            await maybe_render(r.url, page)
        pages[url] = page
        if sitemap_only or (routes is not None and (not include_links or url not in seeds)):
            return []
        return page.get("links", [])

    try:
        while frontier and len(pages) + len(disallowed) < max_pages:
            room = max_pages - len(pages) - len(disallowed)
            batch, frontier = frontier[:room], frontier[room:]
            for links in await asyncio.gather(*map(visit, batch)):
                for u in links:
                    if same(u) and u not in seen:
                        seen.add(u)
                        frontier.append(u)
    finally:
        if renderer:
            await renderer.close()
    return {"origin": origin, "start": start, "pages": pages, "robots_ok": robots.status == 200,
            "robots_text": robots.text[:20000] if robots.status == 200 else "",
            "ai_crawler_access": ai_crawler_access,
            "failed_maps": failed_maps, "maps_pending": bool(queue_maps),
            "sitemap_ok": sitemap_ok, "sitemap_urls": sorted(sitemap_urls), "disallowed": sorted(disallowed),
            "limit_hit": bool(frontier), "rendered": rendered_count, "render_error": render_error}
