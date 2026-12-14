"""Dated, sourced SEO rules, plus a watcher that flags when the official docs change."""
from __future__ import annotations
import datetime as dt, hashlib
from .seo.net import fetch

UPDATES = "https://developers.google.com/search/updates"
REVIEWED = "2026-12-12"
RULES = [
    {"id": "faq-rich-results", "note": "FAQ rich results stopped appearing from 7 May 2026. Do not propose FAQ markup for SERP features.", "source": UPDATES},
    {"id": "practice-problem", "note": "Practice problem structured data docs removed 6 Jan 2026. Do not propose it for exam pages.", "source": UPDATES},
    {"id": "llms-txt", "note": "Google Search does not use llms.txt (clarified 15 Jun 2026). Never score its absence.", "source": UPDATES},
    {"id": "cwv", "note": "Good Core Web Vitals: LCP <= 2.5s, INP <= 200ms, CLS <= 0.1.", "source": "https://web.dev/articles/vitals"},
]
DEPRECATED_SCHEMA = {"FAQPage": "faq-rich-results", "Quiz": "practice-problem", "HowTo": None,
                     "SpecialAnnouncement": None, "CourseInfo": None, "LearningVideo": None}

def status(store) -> dict:
    age = (dt.date.today() - dt.date.fromisoformat(REVIEWED)).days
    watch = store.get("watch", "google-updates")
    return {"reviewed": REVIEWED, "age_days": age, "stale": age > 90 or bool(watch and watch.get("changed")),
            "watch": watch, "rules": RULES}

async def check_for_updates(store, fetcher=fetch) -> dict:
    """Compare the official changelog with the last acknowledged copy. A person reviews changes;
    rules are never rewritten automatically from web content."""
    page = await fetcher(UPDATES, max_bytes=3_000_000)
    if page.status != 200:
        raise RuntimeError(f"changelog returned HTTP {page.status}")
    h = hashlib.sha256(page.text.encode()).hexdigest()
    old = store.get("watch", "google-updates")
    doc = {"id": "google-updates", "hash": h, "checked": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
           "changed": bool(old and (old["hash"] != h or old.get("changed")))}
    return store.put("watch", doc)
