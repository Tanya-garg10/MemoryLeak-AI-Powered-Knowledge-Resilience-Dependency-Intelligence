"""Knowledge ingestion: deterministic extraction -> preview -> human approval -> import.

No LLM or network access is needed. Extracted relationships are always marked
inferred=True and keep their source file and the sentence they came from. They
only become verified=True when a human approves them in the confirm step.
"""
from __future__ import annotations

import csv
import hashlib
import io
import re
from datetime import datetime, timezone
from typing import Any

from ..database.relate_client import RelateClient
from ..database.schema import NODE_LABELS, REL_ENDPOINTS, REL_TYPES, SUBJECT_LABELS, make_id
from ..database.writes import record_event, upsert_rel
from .graph_service import list_entities

MAX_CHARS = 200_000
MAX_RELS = 500
SOURCE_CONFIDENCE = 0.6

# verb phrase -> (relationship type, reversed?, default subject label, default object label)
PATTERNS: list[tuple[str, str, bool, str, str]] = [
    (r"is (?:the )?maintained by", "MAINTAINS", True, "System", "Person"),
    (r"is (?:also )?(?:the )?maintainer of|maintains|is maintaining", "MAINTAINS", False, "Person", "System"),
    (r"is backed up by|is backed by|has backup", "BACKED_BY", False, "KnowledgeAsset", "Person"),
    (r"is documented in|is described in|is written up in", "DOCUMENTED_IN", False, "KnowledgeAsset", "Document"),
    (r"contributes to|works on|is working on", "CONTRIBUTES_TO", False, "Person", "Project"),
    (r"works in|is part of|belongs to|is a member of", "WORKS_IN", False, "Person", "Team"),
    (r"depends on|relies on", "DEPENDS_ON", False, "System", "System"),
    (r"requires|needs", "REQUIRES", False, "System", "KnowledgeAsset"),
    (r"implements", "IMPLEMENTS", False, "Repository", "System"),
    (r"uses|calls", "USES", False, "Project", "System"),
    (r"owns|is the owner of|is responsible for", "OWNS", False, "Person", "System"),
    (r"knows|understands|is the expert on|is the expert in", "KNOWS", False, "Person", "KnowledgeAsset"),
]
COMPILED = [(re.compile(rf"^(?P<a>.+?)\s+(?:{p})\s+(?P<b>.+)$", re.I), t, rev, sl, ol)
            for p, t, rev, sl, ol in PATTERNS]

LEAD = re.compile(r"^(?:the|a|an|our)\s+", re.I)
TRAIL_TYPE_WORDS = re.compile(r"\s+(?:team|system|service|project)$", re.I)

SAMPLES: dict[str, dict[str, str]] = {
    "orion-notes.md": {
        "title": "Project Orion handover notes (Markdown)",
        "content": (
            "# Project Orion notes (synthetic sample)\n\n"
            "- Sofia Alvarez maintains the Billing Engine.\n"
            "- Omar Haddad knows the Fraud Feature Store.\n"
            "- Tara Okafor contributes to Fraud Scoring.\n"
            "- The Reporting API depends on the Data Pipeline.\n"
            "- Reporting API is documented in Reporting API Guide.\n"
            "- Lena Kowalski knows Mobile Release Signing.\n"
            "- Jonas Weber owns the Reporting API.\n"
        ),
    },
    "ownership.csv": {
        "title": "Structured relationship export (CSV)",
        "content": (
            "source,source_type,relationship,target,target_type,evidence\n"
            "Priya Nair,Person,KNOWS,Cluster Capacity Planning,KnowledgeAsset,Capacity review 2026-Q3\n"
            "Marcus Chen,Person,KNOWS,Warehouse ETL Schema Mapping,KnowledgeAsset,Schema workshop notes\n"
            "Omar Haddad,Person,MAINTAINS,Data Pipeline,System,Pairing sessions on ETL jobs\n"
        ),
    },
}


# ------------------------------------------------------------------ parsing
def _split_sentences(text: str) -> list[str]:
    out: list[str] = []
    for line in text.splitlines():
        line = re.sub(r"^\s*(?:[-*+>]|\d+[.)])\s+", "", line.strip())
        line = line.lstrip("#").strip()
        if not line:
            continue
        out.extend(s.strip() for s in re.split(r"(?<=[.;])\s+", line) if s.strip())
    return out


def _clean_name(raw: str) -> str:
    s = raw.strip().strip(".;,:\"'`*_ ")
    s = LEAD.sub("", s)
    return TRAIL_TYPE_WORDS.sub("", s).strip() if s.lower().count(" ") >= 1 else s


class _Resolver:
    """Resolve names to existing graph entities, else propose new ones."""

    def __init__(self, existing: list[dict[str, Any]]):
        self.by_name: dict[str, dict[str, Any]] = {}
        first: dict[str, list[dict[str, Any]]] = {}
        for e in existing:
            self.by_name[e["name"].lower()] = e
            if e["label"] == "Person":
                first.setdefault(e["name"].split()[0].lower(), []).append(e)
        for k, v in first.items():
            if len(v) == 1:
                self.by_name.setdefault(k, v[0])
        self.entities: dict[str, dict[str, Any]] = {}

    def resolve(self, raw: str, default_label: str) -> dict[str, Any] | None:
        name = _clean_name(raw)
        if not name or len(name) > 80:
            return None
        hit = self.by_name.get(name.lower()) or self.by_name.get(
            TRAIL_TYPE_WORDS.sub("", name).lower())
        if not hit:
            # A name not in the graph keeps the type guessed at its first mention in this file.
            prior = next((e for e in self.entities.values() if e["name"].lower() == name.lower()), None)
            if prior:
                return prior
        if hit:
            ent = {"id": hit["id"], "name": hit["name"], "label": hit["label"],
                   "status": "existing", "type_inferred": False}
        else:
            ent = {"id": make_id(default_label, name), "name": name, "label": default_label,
                   "status": "new", "type_inferred": True}
        self.entities.setdefault(ent["id"], ent)
        return self.entities[ent["id"]]


def _extract_text(text: str, filename: str, res: _Resolver) -> tuple[list[dict[str, Any]], int]:
    rels: list[dict[str, Any]] = []
    unmatched = 0
    for sentence in _split_sentences(text):
        matched = False
        for rx, rtype, reverse, sl, ol in COMPILED:
            m = rx.match(sentence)
            if not m:
                continue
            a_raw, b_raw = m.group("a"), m.group("b").rstrip(".;")
            parts = [b_raw]
            if not (res.by_name.get(_clean_name(b_raw).lower())) and re.search(r",|\band\b", b_raw):
                parts = [p for p in re.split(r"\s*,\s*|\s+and\s+", b_raw) if p.strip()]
            for part in parts:
                src, dst = (res.resolve(part, ol), res.resolve(a_raw, sl)) if reverse else \
                           (res.resolve(a_raw, sl), res.resolve(part, ol))
                if src and dst:
                    rels.append(_rel(src, rtype, dst, sentence, filename))
                    matched = True
            if matched:
                break
        if not matched:
            unmatched += 1
    return rels, unmatched


def _extract_csv(text: str, filename: str, res: _Resolver) -> tuple[list[dict[str, Any]], int]:
    reader = csv.DictReader(io.StringIO(text))
    fields = {(f or "").strip().lower(): f for f in (reader.fieldnames or [])}
    rels: list[dict[str, Any]] = []
    skipped = 0

    def resolve(name: str, label: str | None, default: str):
        label = label if label in NODE_LABELS else default
        return res.resolve(name, label)

    if {"source", "relationship", "target"} <= fields.keys():
        for row in reader:
            g = lambda k: (row.get(fields.get(k, ""), "") or "").strip()
            rtype = g("relationship").upper().replace(" ", "_")
            if rtype not in REL_TYPES or not g("source") or not g("target"):
                skipped += 1
                continue
            pairs = sorted(REL_ENDPOINTS[rtype])
            src = resolve(g("source"), g("source_type"), pairs[0][0])
            dst = resolve(g("target"), g("target_type"), pairs[0][1])
            if src and dst:
                rels.append(_rel(src, rtype, dst, g("evidence") or f"CSV row in {filename}", filename))
        return rels, skipped

    key = next((fields[k] for k in ("person", "name", "employee") if k in fields), None)
    if key is None:
        raise ValueError(
            "Unrecognised CSV. Use columns source,relationship,target[,source_type,target_type,evidence] "
            "or a roster with a person/name column plus columns such as team, maintains, knows, owns.")
    colmap = {"team": "WORKS_IN", "works_in": "WORKS_IN", "maintains": "MAINTAINS", "knows": "KNOWS",
              "owns": "OWNS", "contributes_to": "CONTRIBUTES_TO", "project": "CONTRIBUTES_TO"}
    defaults = {"WORKS_IN": "Team", "MAINTAINS": "System", "KNOWS": "KnowledgeAsset", "OWNS": "System",
                "CONTRIBUTES_TO": "Project"}
    for row in reader:
        person = (row.get(key) or "").strip()
        if not person:
            skipped += 1
            continue
        src = res.resolve(person, "Person")
        for col, rtype in colmap.items():
            if col not in fields:
                continue
            for val in re.split(r"[;|]", row.get(fields[col]) or ""):
                if val.strip():
                    dst = res.resolve(val, defaults[rtype])
                    if src and dst:
                        rels.append(_rel(src, rtype, dst, f"{col} column in {filename}: {person}", filename))
    return rels, skipped


def _rel(src: dict[str, Any], rtype: str, dst: dict[str, Any], evidence: str, filename: str) -> dict[str, Any]:
    ok = (src["label"], dst["label"]) in REL_ENDPOINTS[rtype]
    return {
        "source_id": src["id"], "source_name": src["name"], "source_label": src["label"],
        "type": rtype,
        "target_id": dst["id"], "target_name": dst["name"], "target_label": dst["label"],
        "evidence": evidence[:300], "source": filename, "inferred": True,
        "confidence": SOURCE_CONFIDENCE, "valid": ok,
        "warning": None if ok else f"{src['label']} -[{rtype}]-> {dst['label']} is not allowed by the schema",
    }


# ------------------------------------------------------------------ public API
def preview(db: RelateClient, filename: str, content: str) -> dict[str, Any]:
    if len(content) > MAX_CHARS:
        raise ValueError(f"File too large (limit {MAX_CHARS} characters).")
    if not content.strip():
        raise ValueError("File is empty.")
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else "txt"
    if ext not in ("md", "markdown", "txt", "csv"):
        raise ValueError("Supported file types: .md, .txt, .csv")

    res = _Resolver(list_entities(db, limit=500))
    extractor = _extract_csv if ext == "csv" else _extract_text
    rels, unmatched = extractor(content, filename, res)

    seen: set[str] = set()
    unique: list[dict[str, Any]] = []
    for r in rels:
        k = f"{r['source_id']}|{r['type']}|{r['target_id']}"
        if k not in seen:
            seen.add(k)
            r["key"] = k
            unique.append(r)
    unique = unique[:MAX_RELS]

    for r in unique:
        r["already_in_graph"] = bool(r["valid"] and r["source_label"] and db.query(
            f"MATCH (a:{r['source_label']} {{id: $s}})-[x:{r['type']}]->(b:{r['target_label']} {{id: $t}}) "
            "RETURN count(x) AS c", {"s": r["source_id"], "t": r["target_id"]})[0]["c"])

    used = {r["source_id"] for r in unique} | {r["target_id"] for r in unique}
    entities = [e for i, e in res.entities.items() if i in used]
    for e in entities:
        e["key"] = e["id"]
    return {
        "filename": filename, "entities": entities, "relationships": unique,
        "stats": {"entities": len(entities), "new_entities": sum(e["status"] == "new" for e in entities),
                  "relationships": len(unique), "unmatched_sentences": unmatched},
        "notice": ("Extracted relationships are inferred from text and are NOT verified. "
                   "They become verified only if you approve them."),
    }


def confirm(db: RelateClient, filename: str, entities: list[dict[str, Any]],
            relationships: list[dict[str, Any]]) -> dict[str, Any]:
    ent_by_id: dict[str, dict[str, Any]] = {}
    for e in entities:
        if e["label"] not in NODE_LABELS:
            raise ValueError(f"Unsupported label: {e['label']}")
        ent_by_id[e["id"]] = e

    stmts: list[tuple[str, dict[str, Any]]] = []
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    used: set[str] = set()
    for r in relationships:
        if r["type"] not in REL_TYPES:
            raise ValueError(f"Unsupported relationship type: {r['type']}")
        if (r["source_label"], r["target_label"]) not in REL_ENDPOINTS[r["type"]]:
            raise ValueError(f"Relationship not allowed by schema: {r['source_label']} {r['type']} {r['target_label']}")
        used |= {r["source_id"], r["target_id"]}

    for nid in sorted(used):
        e = ent_by_id.get(nid)
        if e is None:
            continue  # must already exist in the graph; checked below
        props = {"name": e["name"], "description": f"Imported from {filename}.",
                 "source": filename, "confidence": SOURCE_CONFIDENCE, "inferred": True,
                 "synthetic": False, "last_verified": now[:10]}
        if e["label"] in SUBJECT_LABELS:
            props.update(criticality=int(e.get("criticality") or 3), documentation_status="none")
        stmts.append((f"MERGE (n:{e['label']} {{id: $id}}) ON CREATE SET n += $props",
                      {"id": nid, "props": {**props, "id": nid}}))

    for r in relationships:
        label_a, label_b = r["source_label"], r["target_label"]
        stmt, params = upsert_rel(label_a, r["source_id"], r["type"], label_b, r["target_id"], {})
        stmt = stmt.replace("SET r += $props",
                            "ON CREATE SET r += $props")
        params["props"] = {
            "evidence": (r.get("evidence") or "")[:300], "source": filename, "inferred": True,
            "verified": True, "verification_status": "human_approved",
            "confidence": SOURCE_CONFIDENCE, "approved_at": now,
        }
        stmts.append((stmt, params))

    digest = hashlib.sha1(
        (filename + "|" + "|".join(sorted(f"{r['source_id']}{r['type']}{r['target_id']}" for r in relationships)))
        .encode()).hexdigest()[:10]
    stmts.append(record_event(f"evt-import-{digest}", "import",
                              f"Approved {len(relationships)} relationship(s) from {filename}", now))

    # Fail early if an endpoint is neither supplied nor already present.
    missing = [i for i in used if i not in ent_by_id and not db.query(
        "MATCH (n {id: $id}) RETURN n.id AS id", {"id": i})]
    if missing:
        raise ValueError(f"Unknown entities: {', '.join(missing)}")

    event_id = f"evt-import-{digest}"
    event_is_new = not db.query("MATCH (e:ImportEvent {id: $id}) RETURN e.id AS id", {"id": event_id})
    counters = db.write_tx(stmts)
    created_rel = counters.get("relationships_created", 0)
    return {
        "nodes_created": counters.get("nodes_created", 0) - (1 if event_is_new else 0),
        "relationships_created": created_rel,
        "relationships_already_present": len(relationships) - created_rel,
        "counts": db.counts(),
    }
