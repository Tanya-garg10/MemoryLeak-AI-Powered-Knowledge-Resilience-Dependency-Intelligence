"""Read-side graph queries. Every function runs real Cypher against Relate."""
from __future__ import annotations

from typing import Any

from ..database.relate_client import RelateClient
from ..database.schema import (
    DEPENDENCY_RELS, DEPENDENT_LABELS, HOLDER_RELS, NODE_LABELS, SUBJECT_LABELS,
    check_label, label_predicate, rel_alt,
)

ENTITY = label_predicate("n", NODE_LABELS)
SUBJECT_N = label_predicate("s", SUBJECT_LABELS)
SUBJECT_ANY = label_predicate("n", SUBJECT_LABELS)
HOLD = rel_alt(HOLDER_RELS)
DEP = rel_alt(DEPENDENCY_RELS)
DEPENDENT_X = label_predicate("x", DEPENDENT_LABELS)

MAX_GRAPH_NODES = 400
MAX_HOPS = 4


def _node(row: dict[str, Any]) -> dict[str, Any]:
    props = dict(row["p"])
    props["label"] = row["label"]
    return props


# ---------------------------------------------------------------- facts
def subject_facts(db: RelateClient) -> dict[str, dict[str, Any]]:
    """Everything the risk engine needs about KnowledgeAsset/System/Process nodes."""
    subjects = db.query(
        f"MATCH (n) WHERE {SUBJECT_ANY} RETURN labels(n)[0] AS label, properties(n) AS p ORDER BY n.id"
    )
    facts: dict[str, dict[str, Any]] = {}
    for row in subjects:
        n = _node(row)
        n.update(holders=[], docs=[], dependents=[])
        facts[n["id"]] = n

    holders = db.query(
        f"MATCH (p:Person)-[r:{HOLD}]->(s) WHERE {SUBJECT_N} "
        "RETURN s.id AS sid, p.id AS pid, p.name AS pname, type(r) AS rel, "
        "coalesce(r.verified, false) AS verified, r.evidence AS evidence, r.inferred AS inferred"
    )
    backups = db.query(
        f"MATCH (s)-[r:BACKED_BY]->(p:Person) WHERE {SUBJECT_N} "
        "RETURN s.id AS sid, p.id AS pid, p.name AS pname, type(r) AS rel, "
        "coalesce(r.verified, false) AS verified, r.evidence AS evidence, r.inferred AS inferred"
    )
    for h in holders + backups:
        if h["sid"] in facts:
            facts[h["sid"]]["holders"].append(
                {k: h[k] for k in ("pid", "pname", "rel", "verified", "evidence", "inferred")}
            )

    docs = db.query(
        f"MATCH (s)-[:DOCUMENTED_IN]->(d:Document) WHERE {SUBJECT_N} "
        "RETURN s.id AS sid, d.id AS did, d.name AS dname, coalesce(d.completeness, 0.0) AS completeness"
    )
    for d in docs:
        if d["sid"] in facts:
            facts[d["sid"]]["docs"].append(
                {"id": d["did"], "name": d["dname"], "completeness": float(d["completeness"])}
            )

    deps = db.query(
        f"MATCH p=(x)-[:{DEP}*1..3]->(s) WHERE {SUBJECT_N} AND {DEPENDENT_X} AND x.id <> s.id "
        "RETURN s.id AS sid, x.id AS xid, x.name AS xname, labels(x)[0] AS xtype, min(length(p)) AS hops"
    )
    for d in deps:
        if d["sid"] in facts:
            facts[d["sid"]]["dependents"].append(
                {"id": d["xid"], "name": d["xname"], "type": d["xtype"], "hops": d["hops"]}
            )
    return facts


# ---------------------------------------------------------------- counts
def label_counts(db: RelateClient) -> dict[str, int]:
    rows = db.query(f"MATCH (n) WHERE {ENTITY} RETURN labels(n)[0] AS label, count(n) AS c")
    out = {l: 0 for l in NODE_LABELS}
    out.update({r["label"]: r["c"] for r in rows})
    return out


def rel_counts(db: RelateClient) -> dict[str, int]:
    rows = db.query("MATCH ()-[r]->() RETURN type(r) AS t, count(r) AS c ORDER BY c DESC")
    return {r["t"]: r["c"] for r in rows}


def recent_activity(db: RelateClient, limit: int = 8) -> list[dict[str, Any]]:
    limit = max(1, min(int(limit), 50))
    return db.query(
        "MATCH (e:ImportEvent) RETURN e.id AS id, e.kind AS kind, e.summary AS summary, e.ts AS ts "
        "ORDER BY e.ts DESC LIMIT $limit",
        {"limit": limit},
    )


# ---------------------------------------------------------------- entities
def list_entities(db: RelateClient, labels: list[str] | None = None, q: str | None = None,
                  limit: int = 100) -> list[dict[str, Any]]:
    labels = [check_label(l) for l in labels] if labels else list(NODE_LABELS)
    limit = max(1, min(int(limit), 500))
    cond = label_predicate("n", labels)
    params: dict[str, Any] = {"limit": limit}
    if q:
        cond += " AND (toLower(n.name) CONTAINS $q OR toLower(coalesce(n.description, '')) CONTAINS $q)"
        params["q"] = q.lower()
    rows = db.query(
        f"MATCH (n) WHERE {cond} RETURN labels(n)[0] AS label, properties(n) AS p "
        "ORDER BY label, n.name LIMIT $limit",
        params,
    )
    return [_node(r) for r in rows]


# ---------------------------------------------------------------- graph
def get_graph(db: RelateClient, labels: list[str] | None = None, center: str | None = None,
              hops: int = 2, limit: int = MAX_GRAPH_NODES) -> dict[str, Any]:
    labels = [check_label(l) for l in labels] if labels else list(NODE_LABELS)
    limit = max(1, min(int(limit), MAX_GRAPH_NODES))
    cond = label_predicate("n", labels)
    params: dict[str, Any] = {"limit": limit}

    if center:
        h = max(1, min(int(hops), MAX_HOPS))  # literal bound: validated integer
        ids = [r["id"] for r in db.query(
            f"MATCH p=(c {{id: $center}})-[*0..{h}]-(x) UNWIND nodes(p) AS n "
            f"WITH DISTINCT n WHERE {cond} RETURN n.id AS id LIMIT $limit",
            {"center": center, "limit": limit},
        )]
        if not ids:
            return {"nodes": [], "edges": [], "truncated": False}
        nodes = db.query(
            "MATCH (n) WHERE n.id IN $ids RETURN labels(n)[0] AS label, properties(n) AS p",
            {"ids": ids},
        )
    else:
        nodes = db.query(
            f"MATCH (n) WHERE {cond} RETURN labels(n)[0] AS label, properties(n) AS p "
            "ORDER BY n.id LIMIT $limit", params,
        )
        ids = [r["p"]["id"] for r in nodes]

    edges = db.query(
        "MATCH (a)-[r]->(b) WHERE a.id IN $ids AND b.id IN $ids "
        "RETURN a.id AS source, b.id AS target, type(r) AS type, properties(r) AS p",
        {"ids": ids},
    )
    total = sum(label_counts(db).get(l, 0) for l in labels)
    return {
        "nodes": [_node(n) for n in nodes],
        "edges": [{"id": f"{e['source']}|{e['type']}|{e['target']}", "source": e["source"],
                   "target": e["target"], "type": e["type"], "properties": e["p"]} for e in edges],
        "truncated": (not center) and total > len(nodes),
    }


def node_detail(db: RelateClient, node_id: str) -> dict[str, Any] | None:
    rows = db.query(
        f"MATCH (n {{id: $id}}) WHERE {ENTITY} RETURN labels(n)[0] AS label, properties(n) AS p",
        {"id": node_id},
    )
    if not rows:
        return None
    out = db.query(
        "MATCH (n {id: $id})-[r]->(m) RETURN type(r) AS type, m.id AS oid, m.name AS oname, "
        "labels(m)[0] AS olabel, properties(r) AS p ORDER BY type, oname",
        {"id": node_id},
    )
    inc = db.query(
        "MATCH (m)-[r]->(n {id: $id}) RETURN type(r) AS type, m.id AS oid, m.name AS oname, "
        "labels(m)[0] AS olabel, properties(r) AS p ORDER BY type, oname",
        {"id": node_id},
    )
    rel = lambda direction, rs: [
        {"direction": direction, "type": r["type"], "other_id": r["oid"], "other_name": r["oname"],
         "other_label": r["olabel"], "properties": r["p"]} for r in rs
    ]
    return {"node": _node(rows[0]), "relationships": rel("out", out) + rel("in", inc)}


def neighbors_within(db: RelateClient, node_id: str, hops: int = 2) -> list[str]:
    h = max(1, min(int(hops), MAX_HOPS))
    rows = db.query(
        f"MATCH p=(c {{id: $id}})-[*1..{h}]-(x) UNWIND nodes(p) AS n WITH DISTINCT n "
        "RETURN n.id AS id LIMIT 500",
        {"id": node_id},
    )
    return [r["id"] for r in rows]
