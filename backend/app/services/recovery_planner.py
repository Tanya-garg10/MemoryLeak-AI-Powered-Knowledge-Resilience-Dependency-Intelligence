"""Knowledge recovery planner. Every recommendation cites graph entities as evidence."""
from __future__ import annotations

from typing import Any

from ..database.relate_client import RelateClient
from .graph_service import DEP, HOLD, subject_facts
from .risk_analyzer import DISCLAIMER, LEVEL_ORDER, analyze_all, doc_coverage
from .simulator import simulate

PRIORITY = {"Critical": "P1", "High": "P2", "Medium": "P3", "Low": "P4"}


def _ev(id_: str, name: str, type_: str) -> dict[str, str]:
    return {"id": id_, "name": name, "type": type_}


def _candidates(db: RelateClient, sid: str, exclude: set[str]) -> list[dict[str, Any]]:
    scores: dict[str, dict[str, Any]] = {}

    def entry(cid: str, name: str) -> dict[str, Any]:
        return scores.setdefault(cid, {"id": cid, "name": name, "score": 0, "reasons": []})

    for r in db.query(
        "MATCH (s {id: $sid})-[:REQUIRES]->(sk:Skill)<-[:KNOWS]-(c:Person) "
        "RETURN c.id AS cid, c.name AS cname, collect(DISTINCT sk.name) AS skills", {"sid": sid}):
        e = entry(r["cid"], r["cname"])
        e["score"] += 3 * len(r["skills"])
        e["reasons"].append(f"has required skill(s): {', '.join(r['skills'])}")
    for r in db.query(
        f"MATCH (h:Person)-[:{HOLD}]->(s {{id: $sid}}) MATCH (h)-[:WORKS_IN]->(t:Team)<-[:WORKS_IN]-(c:Person) "
        "WHERE c.id <> h.id RETURN c.id AS cid, c.name AS cname, collect(DISTINCT t.name) AS teams",
        {"sid": sid}):
        e = entry(r["cid"], r["cname"])
        e["score"] += 2
        e["reasons"].append(f"same team as a current holder: {', '.join(r['teams'])}")
    for r in db.query(
        f"MATCH (pr:Project)-[:{DEP}*1..3]->(s {{id: $sid}}) MATCH (c:Person)-[:CONTRIBUTES_TO]->(pr) "
        "RETURN c.id AS cid, c.name AS cname, collect(DISTINCT pr.name) AS projects", {"sid": sid}):
        e = entry(r["cid"], r["cname"])
        e["score"] += 1
        e["reasons"].append(f"works on dependent project(s): {', '.join(r['projects'][:3])}")

    ranked = [c for c in scores.values() if c["id"] not in exclude]
    ranked.sort(key=lambda c: (-c["score"], c["name"]))
    return ranked[:3]


def _unverified(db: RelateClient, sid: str) -> list[dict[str, Any]]:
    rows = db.query(
        "MATCH (s {id: $sid})-[r]->(m) WHERE NOT coalesce(r.verified, false) AND m.name IS NOT NULL "
        "RETURN 'out' AS dir, type(r) AS type, m.id AS oid, m.name AS oname, labels(m)[0] AS olabel, "
        "r.evidence AS evidence "
        "UNION "
        "MATCH (m)-[r]->(s {id: $sid}) WHERE NOT coalesce(r.verified, false) AND m.name IS NOT NULL "
        "RETURN 'in' AS dir, type(r) AS type, m.id AS oid, m.name AS oname, labels(m)[0] AS olabel, "
        "r.evidence AS evidence", {"sid": sid})
    return rows[:6]


def _related_docs(db: RelateClient, sid: str) -> list[dict[str, Any]]:
    return db.query(
        "MATCH (s {id: $sid})-[:DEPENDS_ON|REQUIRES|USES|IMPLEMENTS]-(o)-[:DOCUMENTED_IN]->(d:Document) "
        "WHERE o.id <> $sid RETURN DISTINCT d.id AS id, d.name AS name, "
        "coalesce(d.completeness, 0.0) AS completeness, o.name AS via LIMIT 5", {"sid": sid})


def _dedupe_docs(docs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    seen: dict[str, dict[str, Any]] = {}
    for d in docs:
        seen.setdefault(d["id"], d)  # directly linked documents come first and win
    return list(seen.values())


def _plan_item(db: RelateClient, f: dict[str, Any], risk: dict[str, Any], priority: str,
               lost_person: dict[str, Any] | None, sim_status: str | None) -> dict[str, Any]:
    sid = f["id"]
    holders = risk["holders"]
    exclude = {h["pid"] for h in holders} | ({lost_person["id"]} if lost_person else set())
    candidates = _candidates(db, sid, exclude)
    docs = f["docs"]
    subject_ev = _ev(sid, f["name"], f["label"])
    tasks: list[dict[str, Any]] = []

    remaining = [h for h in holders if not lost_person or h["pid"] != lost_person["id"]]
    if not remaining:
        who = ", ".join(c["name"] for c in candidates) or "no graph-supported candidate found"
        tasks.append({
            "kind": "assign_owner", "priority": priority,
            "action": f"Assign an interim owner for {f['name']}.",
            "detail": f"No remaining verified holder. Candidates from the graph: {who}.",
            "evidence": [subject_ev] + [_ev(c["id"], c["name"], "Person") for c in candidates],
        })
    elif len(remaining) == 1:
        tasks.append({
            "kind": "add_backup", "priority": priority,
            "action": f"Name and verify a second holder for {f['name']}.",
            "detail": f"{remaining[0]['pname']} is the only verified holder."
                      + (f" Suggested: {candidates[0]['name']}." if candidates else
                         " No graph-supported candidate found; consider cross-training."),
            "evidence": [subject_ev, _ev(remaining[0]["pid"], remaining[0]["pname"], "Person")]
                        + [_ev(c["id"], c["name"], "Person") for c in candidates[:1]],
        })

    cov = doc_coverage(f)
    if cov < 0.8:
        existing = ", ".join(f"{d['name']} ({round(d['completeness'] * 100)}%)" for d in docs)
        tasks.append({
            "kind": "document", "priority": priority,
            "action": f"{'Extend' if docs else 'Write'} documentation for {f['name']}.",
            "detail": (f"Existing: {existing}. " if docs else "No linked documentation. ")
                      + "Capture decisions, operating steps and failure modes.",
            "evidence": [subject_ev] + [_ev(d["id"], d["name"], "Document") for d in docs],
        })

    giver = (lost_person["name"] if lost_person else (remaining[0]["pname"] if remaining else None))
    if candidates and giver:
        c = candidates[0]
        tasks.append({
            "kind": "handover", "priority": priority,
            "action": f"Schedule a handover from {giver} to {c['name']}.",
            "detail": f"{c['name']} {c['reasons'][0]}. Record the session and link it to {f['name']}.",
            "evidence": [subject_ev, _ev(c["id"], c["name"], "Person")],
        })

    unverified = _unverified(db, sid)
    verify = [{"direction": u["dir"], "type": u["type"], "other_id": u["oid"], "other_name": u["oname"],
               "evidence": u["evidence"]} for u in unverified]
    if verify:
        tasks.append({
            "kind": "verify", "priority": priority,
            "action": f"Verify {len(verify)} unconfirmed relationship(s) around {f['name']}.",
            "detail": "; ".join(f"{v['type']} {v['other_name']}" for v in verify),
            "evidence": [subject_ev] + [_ev(v["other_id"], v["other_name"], "Entity") for v in verify],
        })

    related = _related_docs(db, sid)
    return {
        "id": sid, "name": f["name"], "type": f["label"], "risk_level": risk["level"],
        "risk_score": risk["score"], "priority": priority, "simulation_status": sim_status,
        "tasks": tasks, "backup_candidates": candidates,
        "documents_to_review": _dedupe_docs(
            [{"id": d["id"], "name": d["name"], "completeness": d["completeness"], "via": None} for d in docs]
            + [{"id": d["id"], "name": d["name"], "completeness": d["completeness"], "via": d["via"]}
               for d in related]),
        "dependencies_to_verify": [{"id": d["id"], "name": d["name"], "type": d["type"]}
                                   for d in sorted(f["dependents"], key=lambda d: d["hops"])[:5]],
        "verify_relationships": verify,
    }


def build_plan(db: RelateClient, person_id: str | None = None, min_level: str = "Medium") -> dict[str, Any] | None:
    facts = subject_facts(db)
    risks = {r["id"]: r for r in analyze_all(facts)}
    items: list[dict[str, Any]] = []
    lost_person = None

    if person_id:
        sim = simulate(db, person_id)
        if sim is None:
            return None
        lost_person = sim["person"]
        for a in sim["affected"]:
            if a["status"] == "covered":
                continue
            f, r = facts[a["id"]], risks[a["id"]]
            priority = "P1" if a["status"] == "orphaned" and (f.get("criticality") or 0) >= 4 else \
                       "P2" if a["status"] == "orphaned" else "P3"
            items.append(_plan_item(db, f, r, priority, lost_person, a["status"]))
    else:
        cutoff = LEVEL_ORDER.get(min_level.capitalize(), 2)
        for r in risks.values():
            if LEVEL_ORDER[r["level"]] <= cutoff:
                items.append(_plan_item(db, facts[r["id"]], r, PRIORITY[r["level"]], None, None))

    items.sort(key=lambda i: (i["priority"], -i["risk_score"], i["name"]))
    return {
        "scope": {"person": lost_person, "min_level": None if person_id else min_level.capitalize()},
        "items": items,
        "task_count": sum(len(i["tasks"]) for i in items),
        "disclaimer": DISCLAIMER,
    }
