"""Transparent, rule-based knowledge risk scoring.

This is an explainable heuristic, NOT a statistical model. Every point of the
score is attributed to a named factor with its inputs, so a reader can audit
exactly why an item is rated Critical, High, Medium or Low.

Score (0-100) = holders + criticality + documentation gap + dependents
  holders        0 verified holders: 40 | 1: 35 | 2: 8 | 3 or more: 0
  criticality    criticality (1-5) x 3                      (max 15)
  documentation  (1 - best linked document completeness) x 20 (max 20)
  dependents     min(dependent projects/systems/processes, 4) x 2 (max 8)

Only VERIFIED holder relationships count towards coverage. Inferred or
unverified links are listed but do not reduce risk.
"""
from __future__ import annotations

from typing import Any

from ..database.relate_client import RelateClient
from .graph_service import subject_facts

DISCLAIMER = (
    "Illustrative, rule-based assessment of synthetic or imported graph data. "
    "It is not a statistical prediction and says nothing about real employees."
)
LEVELS = [("Critical", 70), ("High", 50), ("Medium", 30), ("Low", 0)]
LEVEL_ORDER = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}


def level_for(score: float) -> str:
    for name, floor in LEVELS:
        if score >= floor:
            return name
    return "Low"


def verified_holders(f: dict[str, Any]) -> list[dict[str, Any]]:
    seen: dict[str, dict[str, Any]] = {}
    for h in f["holders"]:
        if h["verified"] and h["pid"] not in seen:
            seen[h["pid"]] = h
    return list(seen.values())


def unverified_holders(f: dict[str, Any]) -> list[dict[str, Any]]:
    ver = {h["pid"] for h in verified_holders(f)}
    seen: dict[str, dict[str, Any]] = {}
    for h in f["holders"]:
        if not h["verified"] and h["pid"] not in ver and h["pid"] not in seen:
            seen[h["pid"]] = h
    return list(seen.values())


def doc_coverage(f: dict[str, Any]) -> float:
    return max((d["completeness"] for d in f["docs"]), default=0.0)


def assess(f: dict[str, Any]) -> dict[str, Any]:
    holders = verified_holders(f)
    n = len(holders)
    crit = int(f.get("criticality") or f.get("importance") or 1)
    doc = doc_coverage(f)
    deps = len(f["dependents"])

    holder_pts = {0: 40, 1: 35, 2: 8}.get(n, 0)
    crit_pts = crit * 3
    doc_pts = round((1 - doc) * 20)
    dep_pts = min(deps, 4) * 2
    unver = unverified_holders(f)

    holder_detail = (
        "No verified knowledge holder." if n == 0 else
        f"Single verified holder: {holders[0]['pname']}." if n == 1 else
        f"{n} verified holders: {', '.join(h['pname'] for h in holders)}."
    )
    if unver:
        holder_detail += f" {len(unver)} unverified link(s) ({', '.join(h['pname'] for h in unver)}) not counted."

    factors = [
        {"key": "holders", "label": "Knowledge holders", "points": holder_pts, "max_points": 40,
         "detail": holder_detail},
        {"key": "criticality", "label": "Criticality", "points": crit_pts, "max_points": 15,
         "detail": f"Criticality {crit} of 5."},
        {"key": "documentation", "label": "Documentation gap", "points": doc_pts, "max_points": 20,
         "detail": (f"Best linked document is {round(doc * 100)}% complete "
                    f"({', '.join(d['name'] for d in f['docs'])})." if f["docs"]
                    else "No linked documentation.")},
        {"key": "dependents", "label": "Dependency exposure", "points": dep_pts, "max_points": 8,
         "detail": f"{deps} project/system/process dependent(s) within 3 hops."},
    ]
    score = sum(x["points"] for x in factors)
    level = level_for(score)
    return {
        "id": f["id"], "name": f["name"], "type": f["label"],
        "category": f.get("category"), "criticality": crit,
        "score": score, "level": level,
        "holder_count": n, "holders": holders, "unverified_holders": unver,
        "doc_coverage": doc, "documents": f["docs"], "dependents": f["dependents"],
        "single_point_of_failure": n <= 1,
        "factors": factors,
        "explanation": f"{level} ({score}/83): " + " ".join(x["detail"] for x in factors[:3]),
    }


def analyze_all(facts: dict[str, dict[str, Any]]) -> list[dict[str, Any]]:
    items = [assess(f) for f in facts.values()]
    items.sort(key=lambda r: (-r["score"], r["name"]))
    return items


def get_risks(db: RelateClient, level: str | None = None, type_: str | None = None) -> dict[str, Any]:
    items = analyze_all(subject_facts(db))
    if level:
        items = [i for i in items if i["level"].lower() == level.lower()]
    if type_:
        items = [i for i in items if i["type"].lower() == type_.lower()]
    return {"items": items, "disclaimer": DISCLAIMER,
            "method": "holders(40) + criticality(15) + documentation gap(20) + dependents(8)"}


def distribution(items: list[dict[str, Any]]) -> dict[str, int]:
    out = {name: 0 for name, _ in LEVELS}
    for i in items:
        out[i["level"]] += 1
    return out
