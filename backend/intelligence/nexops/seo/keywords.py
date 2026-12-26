"""Keyword intelligence from YOUR Search Console export. No invented volume or difficulty."""
from __future__ import annotations
import csv, io, re, math
from collections import defaultdict
from ..calibration import K, fit_curve

ALIASES = {"query": ("query", "top queries"), "page": ("page", "top pages", "landing page"),
           "clicks": ("clicks",), "impressions": ("impressions",), "position": ("position", "average position")}
STOP = set("a an the of for to in on and or is are how what with my your".split())

def parse_csv(text: str) -> list[dict]:
    reader = csv.DictReader(io.StringIO(text.lstrip("﻿")))
    cols = {k: next((h for h in reader.fieldnames or [] if h.strip().lower() in v), None) for k, v in ALIASES.items()}
    missing = [k for k in ("query", "clicks", "impressions", "position") if not cols[k]]
    if missing:
        raise ValueError(f"CSV is missing columns: {', '.join(missing)}")
    def num(value):
        parsed = float(str(value).replace(",", "").replace("%", "").strip())
        if not math.isfinite(parsed) or parsed < 0:
            raise ValueError("invalid metric")
        return parsed
    rows = []
    for i, r in enumerate(reader, 2):
        try:
            record = {"query": r[cols["query"]].strip().lower(), "page": (r[cols["page"]] if cols["page"] else "") or "",
                      "clicks": num(r[cols["clicks"]]), "impressions": num(r[cols["impressions"]]),
                      "position": num(r[cols["position"]])}
            if record["clicks"] > record["impressions"] or (record["impressions"] and record["position"] < 1):
                raise ValueError(f"inconsistent metrics on CSV line {i}")
            rows.append(record)
        except (ValueError, AttributeError):
            raise ValueError(f"bad value on CSV line {i}") from None
    return rows

def tokens(q: str) -> frozenset:
    return frozenset(w[:-1] if len(w) > 3 and w.endswith("s") else w
                     for w in re.findall(r"[a-z0-9]+", q.lower()) if w not in STOP)

def intent(q: str) -> str:
    t = set(q.lower().split())
    if t & {"buy", "price", "pricing", "subscribe", "register", "signup", "download", "cost"}:
        return "transactional"
    if t & {"best", "vs", "review", "top", "compare"}:
        return "commercial"
    if t & {"login", "portal", "website", "app"}:
        return "navigational"
    return "informational"

def cluster(queries: list[str], threshold: float = 0.5) -> list[list[str]]:
    """Greedy Jaccard clustering; feed queries most-important-first so they seed clusters."""
    clusters: list[tuple[frozenset, list[str]]] = []
    by_token = defaultdict(set)
    for q in queries:
        t = tokens(q)
        best, score = None, threshold
        # A positive Jaccard match must share a token. Preserve insertion order for ties.
        candidates = (sorted(set().union(*(by_token[word] for word in t)))
                      if threshold > 0 else range(len(clusters)))
        for index in candidates:
            c = clusters[index]
            s = len(t & c[0]) / len(t | c[0]) if t | c[0] else 0
            if s >= score:
                best, score = c, s
        if best:
            best[1].append(q)
        else:
            for word in t:
                by_token[word].add(len(clusters))
            clusters.append((t, [q]))
    return [c[1] for c in clusters]

def analyse(rows: list[dict], fitted: dict | None = None, brand_terms: list[str] = ()) -> dict:
    excluded_long_queries = sum(1 for r in rows if len(r["query"]) > 256)
    rows = [r for r in rows if len(r["query"]) <= 256]
    agg = defaultdict(lambda: {"clicks": 0.0, "impressions": 0.0, "pos": 0.0, "pages": defaultdict(float)})
    for r in rows:
        a = agg[r["query"]]
        a["clicks"] += r["clicks"]
        a["impressions"] += r["impressions"]
        a["pos"] += r["position"] * r["impressions"]
        if r["page"]:
            a["pages"][r["page"]] += r["impressions"]
    for a in agg.values():
        a["position"] = a["pos"] / a["impressions"] if a["impressions"] else 0

    fitted = fitted or fit_curve(rows, brand_terms)
    def expected(pos):
        p = max(1, min(10, round(pos)))
        n = fitted["impressions"].get(p, fitted["impressions"].get(str(p), 0))
        ctr = fitted["ctr"].get(p, fitted["ctr"].get(str(p)))
        return ctr, f"your data, {n} impressions" if n >= K else f"mostly prior, only {n} impressions of yours"

    opps, cannibal = [], []
    for q, a in agg.items():
        if not a["impressions"]:
            continue
        pos, ctr = a["position"], a["clicks"] / a["impressions"]
        target = pos if pos <= 3 else max(3, pos - 3)
        exp, basis = expected(target)
        confidence = a["impressions"] / (a["impressions"] + 100)
        if exp is None:
            # A partial or imported calibration can omit this position. Keep
            # the query in totals and cannibalisation checks, but do not invent
            # an opportunity estimate for an unknown expected CTR.
            continue
        gain = a["impressions"] * max(0, exp - ctr)
        if gain >= 1:
            action = ("improve title and description" if pos <= 5 else
                      "strengthen content and internal links" if pos <= 20 else "create or rewrite a dedicated page")
            opps.append({"query": q, "intent": intent(q), "impressions": int(a["impressions"]), "clicks": int(a["clicks"]),
                         "position": round(pos, 1), "action": action, "estimated_extra_clicks": round(gain),
                         "estimate_basis": basis, "score": round(gain * confidence, 1)})
        rivals = [p for p, i in a["pages"].items() if i >= 0.1 * a["impressions"]]
        if len(rivals) > 1:
            cannibal.append({"query": q, "pages": sorted(rivals)})
    opps.sort(key=lambda o: -o["score"])
    ranked = sorted(agg, key=lambda q: -agg[q]["impressions"])
    return {"queries": len(agg), "excluded_long_queries": excluded_long_queries,
            "opportunities": opps[:50], "cannibalisation": cannibal,
            "clusters": [c for c in cluster(ranked) if len(c) > 1][:25],
            "totals": {"clicks": int(sum(a["clicks"] for a in agg.values())),
                       "impressions": int(sum(a["impressions"] for a in agg.values()))},
            "note": "Click gains are estimates, not promises."}
