from __future__ import annotations

from typing import Any

from ..database.relate_client import RelateClient
from ..database.schema import DEPENDENT_LABELS, SUBJECT_LABELS, label_predicate
from .graph_service import DEP, label_counts, recent_activity, rel_counts, subject_facts
from .risk_analyzer import DISCLAIMER, analyze_all, distribution

DEPS_Q = (
    f"MATCH (x)-[r:{DEP}]->(s) WHERE {label_predicate('x', DEPENDENT_LABELS)} AND "
    f"{label_predicate('s', SUBJECT_LABELS)} AND x.id <> s.id "
    "RETURN x.id AS xid, x.name AS xname, labels(x)[0] AS xtype, type(r) AS rel, "
    "s.id AS sid, s.name AS sname, labels(s)[0] AS stype"
)


def build(db: RelateClient) -> dict[str, Any]:
    facts = subject_facts(db)
    risks = analyze_all(facts)
    by_id = {r["id"]: r for r in risks}
    counts = label_counts(db)
    totals = db.counts()

    deps = []
    for d in db.query(DEPS_Q):
        r = by_id.get(d["sid"])
        if r and r["level"] in ("Critical", "High"):
            deps.append({**d, "risk_score": r["score"], "risk_level": r["level"],
                         "holder_count": r["holder_count"]})
    deps.sort(key=lambda d: (-d["risk_score"], d["xname"]))

    assets = [r for r in risks if r["type"] == "KnowledgeAsset"]

    sole: dict[str, dict[str, Any]] = {}
    for r in risks:
        if r["holder_count"] == 1:
            h = r["holders"][0]
            p = sole.setdefault(h["pid"], {"id": h["pid"], "name": h["pname"], "items": []})
            p["items"].append({"id": r["id"], "name": r["name"], "level": r["level"]})
    key_people = sorted(
        ({**p, "count": len(p["items"])} for p in sole.values()), key=lambda p: (-p["count"], p["name"]))
    covered = sum(1 for r in risks if r["holder_count"] >= 2)

    return {
        "coverage": {
            "percent": round(100 * covered / len(risks)) if risks else 0,
            "covered": covered, "total": len(risks),
            "single_holder": sum(1 for r in risks if r["holder_count"] == 1),
            "no_holder": sum(1 for r in risks if r["holder_count"] == 0),
        },
        "key_people": key_people[:6],
        "kpis": {
            "knowledge_assets": counts["KnowledgeAsset"],
            "people_mapped": counts["Person"],
            "critical_systems": sum(1 for r in risks if r["type"] == "System" and r["criticality"] >= 4),
            "uncovered_assets": sum(1 for r in assets if r["holder_count"] <= 1),
            "critical_risks": sum(1 for r in risks if r["level"] == "Critical"),
        },
        "counts": counts,
        "relationship_counts": rel_counts(db),
        "totals": totals,
        "risk_distribution": distribution(risks),
        "top_risks": risks[:6],
        "highest_risk_dependencies": deps[:8],
        "recent_activity": recent_activity(db),
        "disclaimer": DISCLAIMER,
    }
