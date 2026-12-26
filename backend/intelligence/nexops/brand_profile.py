"""SSRF-safe public-site brand extraction; never executes page scripts."""
from __future__ import annotations
import re
from urllib.parse import urljoin
from bs4 import BeautifulSoup
from .seo import net, public_scan

def _extract(html: str, requested: str, final: str, status: int) -> dict:
    soup = BeautifulSoup(html, "lxml")
    def meta(*names):
        for name in names:
            tag = soup.find("meta", attrs={"property": name}) or soup.find("meta", attrs={"name": name})
            if tag and tag.get("content"):
                return tag["content"].strip()
        return None
    icons = [urljoin(final, tag["href"]) for tag in soup.find_all("link", rel=lambda x: x and "icon" in x, href=True)[:5]]
    logos = []
    for tag in soup.select("img[alt], img[src]")[:100]:
        alt, src = tag.get("alt", ""), tag.get("src", "")
        if "logo" in alt.lower() or "logo" in src.lower():
            logos.append({"alt": alt[:120], "url": urljoin(final, src)})
    styles = " ".join(s.get("style", "") for s in soup.find_all(style=True)) + " ".join(
        t.get_text(" ", strip=True) for t in soup.find_all("style"))
    colors = sorted(set(re.findall(r"#[0-9a-fA-F]{3,8}\b", styles)))[:40]
    fonts = sorted(set(re.findall(r"font-family\s*:\s*([^;}{]+)", html, re.I)))[:20]
    headings = [x.get_text(" ", strip=True)[:160] for x in soup.find_all(["h1", "h2"])[:20]]
    return {"requested_url": requested, "final_url": final, "status_code": status,
        "title": soup.title.get_text(" ", strip=True) if soup.title else None,
        "description": meta("description", "og:description"), "theme_color": meta("theme-color"),
        "favicon_candidates": icons, "logo_candidates": logos, "observed_colors": colors,
        "font_families": fonts, "headings": headings,
        "limitations": ["Public HTML and inline styles only; external stylesheets and computed browser styles are not included.",
        "Responsive breakpoints, runtime UI states and interaction details require a browser audit.",
        "Logo and colour candidates require review before becoming canonical design tokens."]}

async def extract_brand(url: str) -> dict:
    target, _ = public_scan.normalize_target(url)
    page = await net.fetch(target, max_bytes=2_000_000, validate_url=public_scan.normalize_target)
    if page.status != 200:
        raise ValueError(f"website returned HTTP {page.status}")
    return _extract(page.text, target, page.url, page.status)
