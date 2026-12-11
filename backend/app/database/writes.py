"""Idempotent write statements (MERGE on stable ids) shared by seed and ingestion."""
from __future__ import annotations

from typing import Any

from .schema import check_label, check_rel

Statement = tuple[str, dict[str, Any]]


def _clean(props: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in props.items() if v is not None}


def upsert_node(label: str, node_id: str, props: dict[str, Any]) -> Statement:
    check_label(label)
    return (
        f"MERGE (n:{label} {{id: $id}}) SET n += $props",
        {"id": node_id, "props": _clean({**props, "id": node_id})},
    )


def upsert_rel(src_label: str, src_id: str, rel: str, dst_label: str, dst_id: str,
               props: dict[str, Any] | None = None) -> Statement:
    check_label(src_label)
    check_label(dst_label)
    check_rel(rel)
    return (
        f"MATCH (a:{src_label} {{id: $src}}), (b:{dst_label} {{id: $dst}}) "
        f"MERGE (a)-[r:{rel}]->(b) SET r += $props",
        {"src": src_id, "dst": dst_id, "props": _clean(props or {})},
    )


def record_event(event_id: str, kind: str, summary: str, ts: str) -> Statement:
    return (
        "MERGE (e:ImportEvent {id: $id}) ON CREATE SET e.kind = $kind, e.summary = $summary, e.ts = $ts",
        {"id": event_id, "kind": kind, "summary": summary, "ts": ts},
    )
