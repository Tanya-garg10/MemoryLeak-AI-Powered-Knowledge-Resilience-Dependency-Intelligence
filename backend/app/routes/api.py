from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request

from ..database import seed as seed_mod
from ..database.relate_client import RelateClient
from ..database.schema import NODE_LABELS, REL_TYPES
from ..models.schemas import AssistantRequest, ConfirmRequest, PreviewRequest, SimulateRequest
from ..services import assistant, dashboard, graph_service, ingestion, recovery_planner, risk_analyzer, simulator

router = APIRouter(prefix="/api")


def db_of(request: Request) -> RelateClient:
    return request.app.state.db


def _labels(types: Optional[str]) -> list[str] | None:
    if not types:
        return None
    labels = [t.strip() for t in types.split(",") if t.strip()]
    bad = [l for l in labels if l not in NODE_LABELS]
    if bad:
        raise HTTPException(400, f"Unknown node type(s): {', '.join(bad)}")
    return labels


@router.get("/health")
def health(request: Request):
    db = db_of(request)
    return {
        "status": "ok",
        "database": "relate",
        "relate_version": db.version(),
        "mode": "directory",
        "path": str(db.path),
        "counts": db.counts(),
        "node_labels": list(NODE_LABELS),
        "relationship_types": list(REL_TYPES),
    }


@router.get("/dashboard")
def get_dashboard(request: Request):
    return dashboard.build(db_of(request))


@router.get("/entities")
def entities(request: Request, types: Optional[str] = None, q: Optional[str] = Query(None, max_length=100),
             limit: int = Query(100, ge=1, le=500)):
    return {"items": graph_service.list_entities(db_of(request), _labels(types), q, limit)}


@router.get("/graph")
def graph(request: Request, types: Optional[str] = None, center: Optional[str] = Query(None, max_length=120),
          hops: int = Query(2, ge=1, le=4), limit: int = Query(400, ge=1, le=400)):
    return graph_service.get_graph(db_of(request), _labels(types), center, hops, limit)


@router.get("/graph/node/{node_id}")
def graph_node(request: Request, node_id: str):
    db = db_of(request)
    detail = graph_service.node_detail(db, node_id)
    if detail is None:
        raise HTTPException(404, f"Node {node_id!r} not found")
    risk = next((r for r in risk_analyzer.analyze_all(graph_service.subject_facts(db))
                 if r["id"] == node_id), None)
    detail["risk"] = risk
    return detail


@router.get("/ingest/samples")
def ingest_samples():
    return {"items": [{"filename": k, **v} for k, v in ingestion.SAMPLES.items()]}


@router.post("/ingest/preview")
def ingest_preview(request: Request, body: PreviewRequest):
    try:
        return ingestion.preview(db_of(request), body.filename, body.content)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/ingest/confirm")
def ingest_confirm(request: Request, body: ConfirmRequest):
    try:
        return ingestion.confirm(db_of(request), body.filename,
                                 [e.model_dump() for e in body.entities],
                                 [r.model_dump() for r in body.relationships])
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.get("/risks")
def risks(request: Request, level: Optional[str] = None, type: Optional[str] = None):
    return risk_analyzer.get_risks(db_of(request), level, type)


@router.post("/simulate")
def simulate(request: Request, body: SimulateRequest):
    result = simulator.simulate(db_of(request), body.person_id)
    if result is None:
        raise HTTPException(404, f"Person {body.person_id!r} not found")
    return result


@router.get("/recovery-plan")
def recovery_plan(request: Request, person_id: Optional[str] = None,
                  min_level: str = Query("Medium", max_length=10)):
    if min_level.lower() not in ("critical", "high", "medium", "low"):
        raise HTTPException(400, "min_level must be one of Critical, High, Medium, Low")
    plan = recovery_planner.build_plan(db_of(request), person_id, min_level)
    if plan is None:
        raise HTTPException(404, f"Person {person_id!r} not found")
    return plan


@router.post("/assistant/query")
def assistant_query(request: Request, body: AssistantRequest):
    return assistant.answer(db_of(request), body.question)


@router.post("/admin/seed")
def admin_seed(request: Request):
    """Idempotently (re)load the synthetic dataset. Never deletes anything."""
    db = db_of(request)
    counters = seed_mod.seed(db)
    return {"loaded": "synthetic Northstar Labs dataset", "created": {
        "nodes": counters.get("nodes_created", 0),
        "relationships": counters.get("relationships_created", 0)}, "counts": db.counts()}
