"""Replace planning assumptions with estimates from your own data.

1. Click-through curve: per position, your data shrunk toward a prior, then forced to be non-increasing.
2. Impact multipliers: did pages with a verified fix gain clicks relative to untouched pages?
   Correlational evidence, shrunk toward 1.0 and bounded, never proof of cause.
"""
from __future__ import annotations
import datetime as dt, math, statistics
from collections import defaultdict
from urllib.parse import urlsplit

PRIOR = {1: .25, 2: .14, 3: .09, 4: .065, 5: .05, 6: .038, 7: .03, 8: .025, 9: .02, 10: .018}
K = 500                      # impressions at which your data weighs as much as the prior
MIN_PAGES = 5                # observations before a multiplier is used

def fit_curve(rows: list[dict], brand_terms: list[str] = ()) -> dict:
    clicks, imps = defaultdict(float), defaultdict(float)
    for r in rows:
        if any(b.lower() in r["query"] for b in brand_terms if b):
            continue                          # brand searches inflate click-through
        p = max(1, min(10, round(r["position"])))
        clicks[p] += r["clicks"]
        imps[p] += r["impressions"]
    blocks: list[list] = []                   # pool adjacent violators
    for p in range(1, 11):
        weight = imps[p] + K
        blocks.append([(clicks[p] + K * PRIOR[p]) / weight, weight, [p]])
        while len(blocks) > 1 and blocks[-1][0] > blocks[-2][0]:
            v2, w2, p2 = blocks.pop()
            v1, w1, p1 = blocks.pop()
            blocks.append([(v1 * w1 + v2 * w2) / (w1 + w2), w1 + w2, p1 + p2])
    curve = {p: v for v, _, ps in blocks for p in ps}
    return {"ctr": curve, "impressions": {p: int(imps[p]) for p in range(1, 11)}}

def save_snapshot(store, site: str, period_end: str, rows: list[dict]) -> dict:
    dt.date.fromisoformat(period_end)         # raises ValueError on bad input
    host = urlsplit(site if "://" in site else "https://" + site).netloc.lower()
    if not host:
        raise ValueError("site must be a domain or URL")
    if not rows:
        raise ValueError("the export has no rows")
    return store.put("snapshot", {"id": f"{host}:{period_end}", "site": host, "period_end": period_end, "rows": rows})

def _by_page(rows):
    from .seo.crawler import normalise
    out = defaultdict(float)
    for r in rows:
        if r["page"]:
            out[normalise(r["page"])] += r["clicks"]
    return out

def impact_multipliers(snapshots: list[dict], fixes: list[dict]) -> dict:
    """Compare consecutive exports of the same site around each verified fix."""
    from .seo.crawler import normalise
    obs: dict[str, list[tuple[float, float]]] = defaultdict(list)     # code -> (effect, weight)
    sites = defaultdict(list)
    for s in snapshots:
        sites[s["site"]].append(s)
    for site, snaps in sites.items():
        snaps.sort(key=lambda s: s["period_end"])
        for before, after in zip(snaps, snaps[1:]):
            treated = defaultdict(set)
            for f in fixes:
                if before["period_end"] < f["date"] < after["period_end"]:
                    for url in f["urls"]:
                        if urlsplit(url).netloc.lower() == site:
                            treated[normalise(url)].add(f["code"])
            a, b = _by_page(before["rows"]), _by_page(after["rows"])
            change = {p: math.log((b.get(p, 0) + 1) / (a.get(p, 0) + 1)) for p in set(a) | set(b)}
            control = [v for p, v in change.items() if p not in treated]
            if len(control) < 3:
                continue
            baseline = statistics.median(control)          # removes site-wide and seasonal movement
            for page, codes in treated.items():
                if page in change:
                    for code in codes:                     # several fixes share the credit
                        obs[code].append((change[page] - baseline, 1 / len(codes)))
    out = {}
    for code, values in obs.items():
        n = sum(w for _, w in values)
        mean = sum(v * w for v, w in values) / n
        used = len(values) >= MIN_PAGES
        mult = math.exp(mean * n / (n + 20))
        out[code] = {"multiplier": round(max(0.5, min(1.5, mult)), 3) if used else 1.0,
                     "pages": len(values), "used": used}
    return out
