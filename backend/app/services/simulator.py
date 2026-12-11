"""Knowledge-loss simulation.

Read-only: the source graph is never modified and results are not persisted.
Connections and traversal come from Cypher; coverage maths is done on the
facts those queries return.
"""
from __future__ import annotations

from typing import Any

from ..database.relate_client import RelateClient
from ..database.schema import HOLDER_RELS, SUBJECT_LABELS
from .graph_service import DEP, DEPENDENT_X, HOLD, SUBJECT_N, subject_facts
from .risk_analyzer import DISCLAIMER, assess, doc_coverage, verified_holders

MAX_HOPS = 4
PARTIAL_WEIGHT = 0.25

CONNECTED_Q = (
    f"MATCH (p:Person {{id: $pid}})-[r:{HOLD}]->(s) WHERE {SUBJECT_N} "
    "RETURN s.id AS sid, type(r) AS rel, coalesce(r.verified, false) AS verified "
    "UNION "
    f"MATCH (s)-[r:BACKED_BY]->(p:Person {{id: $pid}}) WHERE {SUBJECT_N} "
    "RETURN s.id AS sid, type(r) AS rel, coalesce(r.verified, false) AS verified"
)

TRAVERSAL_Q = (
    f"MATCH p=(x)-[:{DEP}*1..{MAX_HOPS}]->(s) "
    f"WHERE s.id IN $sids AND {DEPENDENT_X} AND x.id <> s.id "
    "RETURN s.id AS sid, x.id AS xid, x.name AS xname, labels(x)[0] AS xtype, "
    "length(p) AS hops, [n IN nodes(p) | n.name] AS names, [r IN relationships(p) | type(r)] AS types "
    "ORDER BY hops LIMIT 400"
)


def _weight(f: dict[str, Any]) -> float:
    crit = int(f.get("criticality") or f.get("importance") or 1)
    return crit * (1 + (1 - doc_coverage(f)))


def _band(score: int) -> str:
    return ("Severe" if score >= 30 else "Significant" if score >= 15
            else "Moderate" if score >= 5 else "Minimal")


def simulate(db: RelateClient, person_id: str) -> dict[str, Any] | None:
    people = db.query(
        "MATCH (p:Person {id: $pid}) RETURN p.id AS id, p.name AS name, p.category AS role",
        {"pid": person_id},
    )
    if not people:
        return None
    person = people[0]

    connected = db.query(CONNECTED_Q, {"pid": person_id})
    facts = subject_facts(db)
    connected_ids = sorted({c["sid"] for c in connected if c["sid"] in facts})

    affected: list[dict[str, Any]] = []
    for sid in connected_ids:
        f = facts[sid]
        verified = verified_holders(f)
        if person_id not in {h["pid"] for h in verified}:
            continue  # only an unverified link: loss does not change verified coverage
        remaining = [h for h in verified if h["pid"] != person_id]
        status = "orphaned" if not remaining else "single_remaining" if len(remaining) == 1 else "covered"
        affected.append({
            "id": sid, "name": f["name"], "type": f["label"], "criticality": f.get("criticality"),
            "status": status, "remaining_holders": remaining,
            "doc_coverage": doc_coverage(f), "documents": f["docs"],
            "baseline_risk": assess(f)["level"],
            "holders_before": len(verified),
        })

    exposed_ids = [a["id"] for a in affected if a["status"] != "covered"]
    paths: dict[tuple[str, str], dict[str, Any]] = {}
    if exposed_ids:
        for row in db.query(TRAVERSAL_Q, {"sids": exposed_ids}):
            key = (row["sid"], row["xid"])
            if key not in paths:  # rows are ordered by hops: first is the shortest
                paths[key] = row

    by_dep: dict[str, dict[str, Any]] = {}
    for (sid, xid), row in paths.items():
        d = by_dep.setdefault(xid, {
            "id": xid, "name": row["xname"], "type": row["xtype"],
            "doc_coverage": doc_coverage(facts[xid]) if xid in facts else None,
            "exposed_via": [],
        })
        d["exposed_via"].append({
            "subject_id": sid, "subject_name": facts[sid]["name"], "hops": row["hops"],
            "path": row["names"], "relationships": row["types"],
        })
    dependents = sorted(by_dep.values(), key=lambda d: (d["type"], d["name"]))
    weak_deps = [d for d in dependents if d["doc_coverage"] is not None and d["doc_coverage"] < 0.5]

    total_w = sum(_weight(f) for f in facts.values()) or 1.0
    lost = sum(_weight(facts[a["id"]]) for a in affected if a["status"] == "orphaned")
    partial = sum(_weight(facts[a["id"]]) for a in affected if a["status"] == "single_remaining")
    score = min(100, round(100 * (lost + PARTIAL_WEIGHT * partial) / total_w))

    order = {"orphaned": 0, "single_remaining": 1, "covered": 2}
    affected.sort(key=lambda a: (order[a["status"]], -(a["criticality"] or 0), a["name"]))
    orphaned = [a for a in affected if a["status"] == "orphaned"]
    weak_subjects = [a for a in affected if a["status"] != "covered" and a["doc_coverage"] < 0.5]

    summary = (
        f"If {person['name']} became unavailable, {len(orphaned)} knowledge area(s) would have no "
        f"remaining verified holder, {sum(a['status'] == 'single_remaining' for a in affected)} would "
        f"be left with a single holder, and {len(dependents)} project/system/process(es) depend on "
        f"exposed knowledge. {len(weak_subjects)} exposed item(s) are weakly documented (<50%)."
    )
    return {
        "person": person,
        "impact": {
            "score": score, "band": _band(score),
            "formula": (
                "100 x (weight of orphaned items + 0.25 x weight of items left with one holder) / "
                "total weight of all items; weight = criticality x (2 - documentation coverage)."
            ),
        },
        "summary": summary,
        "affected": affected,
        "orphaned_count": len(orphaned),
        "dependents": dependents,
        "weakly_documented_dependents": weak_deps,
        "weakly_documented_exposed": [{"id": a["id"], "name": a["name"], "doc_coverage": a["doc_coverage"]}
                                      for a in weak_subjects],
        "queries": {"connected": CONNECTED_Q, "traversal": TRAVERSAL_Q},
        "read_only": True,
        "disclaimer": DISCLAIMER,
    }
