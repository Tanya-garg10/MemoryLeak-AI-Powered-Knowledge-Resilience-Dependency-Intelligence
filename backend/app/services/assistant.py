"""Graph-grounded assistant.

Deterministic intent routing: each question is mapped to parameterized, bounded
Cypher against Relate, and the answer is composed only from the returned rows.
Nothing is generated from model memory, so there is nothing to hallucinate; if
the graph has no answer the assistant says so.
"""
from __future__ import annotations

import re
from typing import Any

from ..database.relate_client import RelateClient
from ..database.schema import NODE_LABELS
from .graph_service import DEP, HOLD, list_entities, subject_facts
from .recovery_planner import build_plan
from .risk_analyzer import analyze_all
from .simulator import simulate

LIMIT = 25
STOP = {"the", "a", "an", "of", "and", "or", "to", "is", "are", "what", "which", "who", "if", "on",
        "in", "for", "has", "have", "with", "that", "this", "does", "do", "system", "systems",
        "maintainer", "owner", "leaves", "leave", "left", "depend", "depends", "could", "be",
        "affected", "knowledge", "critical", "all", "my", "me", "can", "would", "happen", "happens",
        "become", "becomes", "unavailable", "lack", "lacks", "without", "documentation", "backup"}


class Trace:
    """Records the Cypher the assistant actually ran."""

    def __init__(self, db: RelateClient):
        self.db = db
        self.queries: list[dict[str, Any]] = []

    def run(self, cypher: str, params: dict[str, Any]) -> list[dict[str, Any]]:
        rows = self.db.query(cypher, params)
        self.queries.append({"cypher": cypher, "params": params, "rows": len(rows)})
        return rows


def _tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower()) if len(t) > 2 and t not in STOP}


def find_entities(question: str, entities: list[dict[str, Any]]) -> list[dict[str, Any]]:
    q = question.lower()
    qt = _tokens(question)
    scored: list[tuple[int, dict[str, Any]]] = []
    for e in entities:
        name = e["name"].lower()
        if name in q:
            scored.append((100 + len(name), e))
            continue
        nt = _tokens(e["name"])
        if e["label"] == "Person":
            first = name.split()[0]
            if re.search(rf"\b{re.escape(first)}\b", q):
                scored.append((60, e))
            continue
        overlap = len(nt & qt)
        if overlap and e["label"] in ("System", "KnowledgeAsset", "Process", "Project"):
            bonus = 5 if e["label"] == "System" else 0
            scored.append((10 * overlap + bonus, e))
    scored.sort(key=lambda s: (-s[0], s[1]["name"]))
    return [e for _, e in scored[:3]]


def _ref(e: dict[str, Any]) -> dict[str, str]:
    return {"id": e["id"], "name": e["name"], "type": e.get("label") or e.get("type", "")}


def _result(answer: str, intent: str, trace: Trace, entities=None, paths=None, found=True,
            suggestions: list[str] | None = None) -> dict[str, Any]:
    return {"answer": answer, "intent": intent, "found": found, "entities": entities or [],
            "paths": paths or [], "queries": trace.queries, "suggestions": suggestions or []}


SUGGESTIONS = [
    "Which systems depend on Alex?",
    "What knowledge has no backup owner?",
    "Which critical processes lack documentation?",
    "What could be affected if the payment-system maintainer leaves?",
    "Which knowledge assets should be preserved first?",
]


def answer(db: RelateClient, question: str) -> dict[str, Any]:
    trace = Trace(db)
    q = question.strip()
    if not q:
        return _result("Ask a question about people, systems, documentation or risk.", "empty", trace,
                       found=False, suggestions=SUGGESTIONS)
    low = q.lower()
    known = list_entities(db, limit=500)
    trace.queries.append({"cypher": "MATCH (n) WHERE <entity labels> RETURN labels(n)[0], properties(n) "
                                    "ORDER BY label, n.name LIMIT $limit", "params": {"limit": 500},
                          "rows": len(known)})
    matches = find_entities(q, known)
    person = next((m for m in matches if m["label"] == "Person"), None)
    named = next((m for m in matches if m["label"] != "Person"), None)

    leave = re.search(r"\b(leave|leaves|left|leaving|unavailable|quit|departs?|departure|absent|gone)\b", low)
    preserve = re.search(r"\b(preserve|preserved|prioriti[sz]e|priority|first|recover|handover|most urgent)\b", low)
    nobackup = re.search(r"\b(no backup|without (?:a )?backup|single|only one|sole|no second|"
                         r"no alternative|backup owner|bus factor)\b", low)
    lack_docs = re.search(r"\b(lack|lacks|missing|undocumented|no documentation|not documented|"
                          r"poorly documented|documentation|docs)\b", low)
    depends = re.search(r"depend|rely|relies|affected|impact|connected", low)
    who = re.search(r"\bwho\b.*\b(knows?|holds?|maintains?|owns?|expert|responsible)\b|"
                    r"\b(maintainer|owner|holders?)\b", low)

    # 1. departure / dependency of a person
    if person and (leave or depends):
        return _person_answer(trace, person, bool(leave))
    # 2. departure of a named system's maintainer
    if named and leave:
        return _holders_answer(trace, named, simulate_if_leave=True)
    if preserve:
        return _preserve_answer(trace)
    if nobackup:
        return _no_backup_answer(trace, low)
    if lack_docs:
        return _docs_answer(trace, low)
    if named and who:
        return _holders_answer(trace, named, simulate_if_leave=False)
    if person:
        return _person_answer(trace, person, False)
    if named:
        return _entity_answer(trace, named)
    return _result(
        "I can't answer that from the graph. I can answer questions about who holds knowledge, "
        "what depends on a person or system, backup coverage, documentation gaps, loss scenarios "
        "and what to preserve first.", "unknown", trace, found=False, suggestions=SUGGESTIONS)


# ---------------------------------------------------------------- intents
def _person_answer(trace: Trace, person: dict[str, Any], leaving: bool) -> dict[str, Any]:
    sim = simulate(trace.db, person["id"])
    trace.queries.append({"cypher": sim["queries"]["connected"], "params": {"pid": person["id"]},
                          "rows": len(sim["affected"])})
    trace.queries.append({"cypher": sim["queries"]["traversal"], "params": {"sids": "<exposed ids>"},
                          "rows": len(sim["dependents"])})
    if not sim["affected"]:
        return _result(f"{person['name']} has no verified knowledge-holder links in the graph.",
                       "person_dependencies", trace, [_ref(person)], found=False)
    lines = [f"{a['name']} ({a['type']}): " + (
        "no remaining verified holder" if a["status"] == "orphaned" else
        f"only {a['remaining_holders'][0]['pname']} would remain" if a["status"] == "single_remaining" else
        f"covered by {len(a['remaining_holders'])} others") for a in sim["affected"][:LIMIT]]
    deps = [f"{d['name']} ({d['type']})" for d in sim["dependents"][:LIMIT]]
    head = (f"If {person['name']} became unavailable: " if leaving else
            f"{person['name']} holds verified knowledge of {len(sim['affected'])} item(s). ")
    text = head + "\n\nKnowledge held:\n- " + "\n- ".join(lines)
    if deps:
        text += "\n\nDepend on exposed knowledge:\n- " + "\n- ".join(deps)
    text += f"\n\nIllustrative impact: {sim['impact']['score']}/100 ({sim['impact']['band']})."
    paths = [{"names": v["path"], "types": v["relationships"]}
             for d in sim["dependents"][:LIMIT] for v in d["exposed_via"][:1]]
    ents = [_ref(person)] + [{"id": a["id"], "name": a["name"], "type": a["type"]} for a in sim["affected"][:8]]
    return _result(text, "person_dependencies", trace, ents, paths)


def _holders_answer(trace: Trace, subject: dict[str, Any], simulate_if_leave: bool) -> dict[str, Any]:
    rows = trace.run(
        f"MATCH (p:Person)-[r:{HOLD}]->(s {{id: $id}}) RETURN p.id AS pid, p.name AS pname, type(r) AS rel, "
        "coalesce(r.verified, false) AS verified, r.evidence AS evidence "
        "UNION MATCH (s {id: $id})-[r:BACKED_BY]->(p:Person) RETURN p.id AS pid, p.name AS pname, "
        "type(r) AS rel, coalesce(r.verified, false) AS verified, r.evidence AS evidence",
        {"id": subject["id"]})
    if not rows:
        return _result(f"The graph has no recorded holder for {subject['name']}.", "holders", trace,
                       [_ref(subject)], found=False)
    text = f"Holders of {subject['name']}:\n- " + "\n- ".join(
        f"{r['pname']} ({r['rel']}, {'verified' if r['verified'] else 'unverified'})" for r in rows[:LIMIT])
    ents = [_ref(subject)] + [{"id": r["pid"], "name": r["pname"], "type": "Person"} for r in rows]
    paths = [{"names": [r["pname"], subject["name"]], "types": [r["rel"]]} for r in rows]
    verified = sorted({r["pid"] for r in rows if r["verified"]})
    if simulate_if_leave:
        extra = []
        for pid in verified[:3]:
            sim = simulate(trace.db, pid)
            trace.queries.append({"cypher": sim["queries"]["traversal"], "params": {"sids": "<exposed ids>"},
                                  "rows": len(sim["dependents"])})
            mine = next((a for a in sim["affected"] if a["id"] == subject["id"]), None)
            extra.append(f"- If {sim['person']['name']} left: {subject['name']} would be "
                         + ("left with NO verified holder" if mine and mine["status"] == "orphaned" else
                            "left with one holder" if mine and mine["status"] == "single_remaining" else "still covered")
                         + f"; overall impact {sim['impact']['score']}/100 ({sim['impact']['band']}), "
                           f"{sim['orphaned_count']} item(s) orphaned.")
            ents.append({"id": pid, "name": sim["person"]["name"], "type": "Person"})
        if extra:
            text += "\n\nScenarios:\n" + "\n".join(extra)
    return _result(text, "holders", trace, ents, paths)


def _no_backup_answer(trace: Trace, low: str) -> dict[str, Any]:
    facts = subject_facts(trace.db)
    trace.queries.append({"cypher": "(subject_facts: holder, document and dependency queries)", "params": {},
                          "rows": len(facts)})
    items = [r for r in analyze_all(facts) if r["holder_count"] <= 1]
    if "asset" in low or "knowledge" in low:
        pref = [r for r in items if r["type"] == "KnowledgeAsset"]
        items = pref or items
    if not items:
        return _result("Every knowledge item in the graph has at least two verified holders.",
                       "no_backup", trace, found=False)
    lines = [f"{r['name']} ({r['type']}): " + (r["holders"][0]["pname"] if r["holders"] else "nobody")
             + f" is the only verified holder; risk {r['level']}" for r in items[:LIMIT]]
    text = f"{len(items)} item(s) have no verified backup owner:\n- " + "\n- ".join(lines)
    paths = [{"names": [r["holders"][0]["pname"], r["name"]], "types": [r["holders"][0]["rel"]]}
             for r in items[:LIMIT] if r["holders"]]
    return _result(text, "no_backup", trace, [_ref(r) for r in items[:10]], paths)


def _docs_answer(trace: Trace, low: str) -> dict[str, Any]:
    facts = subject_facts(trace.db)
    trace.queries.append({"cypher": "(subject_facts: holder, document and dependency queries)", "params": {},
                          "rows": len(facts)})
    items = analyze_all(facts)
    want = "Process" if "process" in low else "System" if "system" in low else \
           "KnowledgeAsset" if "asset" in low else None
    crit_only = "critical" in low
    items = [r for r in items if r["doc_coverage"] < 0.5 and (want is None or r["type"] == want)
             and (not crit_only or r["criticality"] >= 4)]
    if not items:
        return _result("No matching items have documentation below 50% in the graph.", "documentation",
                       trace, found=False)
    lines = [f"{r['name']} ({r['type']}, criticality {r['criticality']}): "
             + (f"best document {round(r['doc_coverage'] * 100)}% complete" if r["documents"] else "no documentation")
             for r in items[:LIMIT]]
    paths = [{"names": [r["name"], d["name"]], "types": ["DOCUMENTED_IN"]} for r in items[:LIMIT] for d in r["documents"][:1]]
    return _result(f"{len(items)} item(s) are undocumented or weakly documented:\n- " + "\n- ".join(lines),
                   "documentation", trace, [_ref(r) for r in items[:10]], paths)


def _preserve_answer(trace: Trace) -> dict[str, Any]:
    plan = build_plan(trace.db, None, "High")
    trace.queries.append({"cypher": "(recovery plan: risk facts + candidate/skill/team/project queries)",
                          "params": {"min_level": "High"}, "rows": len(plan["items"])})
    if not plan["items"]:
        return _result("No Critical or High risk items are in the graph.", "preserve", trace, found=False)
    lines = []
    for i in plan["items"][:8]:
        cand = i["backup_candidates"][0]["name"] if i["backup_candidates"] else "no candidate found"
        lines.append(f"{i['priority']} {i['name']} ({i['risk_level']}, {i['risk_score']}): "
                     f"suggested backup {cand}")
    return _result("Preserve these first, ordered by risk score:\n- " + "\n- ".join(lines), "preserve", trace,
                   [{"id": i["id"], "name": i["name"], "type": i["type"]} for i in plan["items"][:8]])


def _entity_answer(trace: Trace, e: dict[str, Any]) -> dict[str, Any]:
    rows = trace.run(
        "MATCH (n {id: $id})-[r]-(m) RETURN type(r) AS t, startNode(r).id = $id AS outgoing, m.name AS name "
        "ORDER BY t, name LIMIT 25", {"id": e["id"]})
    if not rows:
        return _result(f"{e['name']} exists but has no recorded relationships.", "entity", trace, [_ref(e)])
    text = f"{e['name']} ({e['label']}):\n- " + "\n- ".join(
        f"{r['t']} {'->' if r['outgoing'] else '<-'} {r['name']}" for r in rows)
    return _result(text, "entity", trace, [_ref(e)])
