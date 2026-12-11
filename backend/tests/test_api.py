import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


@pytest.fixture()
def client(tmp_path):
    settings = Settings(db_path=tmp_path / "graph", auto_seed=True, cors_origins=())
    with TestClient(create_app(settings)) as c:
        yield c


def test_health_reports_relate_directory_store(client):
    h = client.get("/api/health").json()
    assert h["database"] == "relate" and h["mode"] == "directory"
    assert h["counts"]["nodes"] == 64 and h["counts"]["relationships"] == 153


def test_dashboard_graph_and_node(client):
    d = client.get("/api/dashboard").json()
    assert d["kpis"]["people_mapped"] == 8 and d["kpis"]["knowledge_assets"] == 12
    g = client.get("/api/graph").json()
    assert len(g["nodes"]) == 63 and len(g["edges"]) == 153
    assert all(isinstance(e["source"], str) and e["source"].split("-")[0] in
               {"p", "t", "ka", "pr", "s", "repo", "doc", "sk", "proc", "dec"} for e in g["edges"])
    assert g["edges"][0]["properties"]["source"] == "synthetic-seed"
    n = client.get("/api/graph/node/s-billing").json()
    assert n["risk"]["level"] == "Critical"
    assert client.get("/api/graph/node/nope").status_code == 404
    sub = client.get("/api/graph", params={"center": "p-alex", "hops": 1}).json()
    assert 0 < len(sub["nodes"]) < 63
    assert client.get("/api/graph", params={"types": "Bogus"}).status_code == 400


def test_risks_simulate_recovery(client):
    r = client.get("/api/risks", params={"level": "Critical"}).json()
    assert r["items"] and all(i["level"] == "Critical" for i in r["items"])
    s = client.post("/api/simulate", json={"person_id": "p-alex"}).json()
    assert s["read_only"] and s["orphaned_count"] >= 3
    assert client.post("/api/simulate", json={"person_id": "zzz"}).status_code == 404
    plan = client.get("/api/recovery-plan", params={"person_id": "p-alex"}).json()
    assert plan["items"] and plan["items"][0]["tasks"]
    assert client.get("/api/recovery-plan", params={"min_level": "bogus"}).status_code == 400


def test_assistant_answers_from_graph(client):
    a = client.post("/api/assistant/query", json={"question": "Which systems depend on Alex?"}).json()
    assert a["intent"] == "person_dependencies" and "Billing Engine" in a["answer"] and a["queries"]
    a = client.post("/api/assistant/query", json={"question": "What knowledge has no backup owner?"}).json()
    assert a["intent"] == "no_backup" and "Payment Routing Rules" in a["answer"]
    a = client.post("/api/assistant/query", json={"question": "Which critical processes lack documentation?"}).json()
    assert "Month-End Financial Close" in a["answer"]
    a = client.post("/api/assistant/query",
                    json={"question": "What could be affected if the payment-system maintainer leaves?"}).json()
    assert a["intent"] == "holders" and "Alex Rivera" in a["answer"]
    a = client.post("/api/assistant/query", json={"question": "Which knowledge assets should be preserved first?"}).json()
    assert a["intent"] == "preserve"
    a = client.post("/api/assistant/query", json={"question": "What is the weather on Mars?"}).json()
    assert a["found"] is False


def test_ingestion_preview_confirm_is_idempotent_and_changes_risk(client):
    sample = client.get("/api/ingest/samples").json()["items"][0]
    p = client.post("/api/ingest/preview", json={"filename": sample["filename"], "content": sample["content"]}).json()
    rels = p["relationships"]
    assert rels and all(r["inferred"] and r["source"] == sample["filename"] for r in rels)
    target = next(r for r in rels if r["source_name"] == "Sofia Alvarez" and r["target_name"] == "Billing Engine")
    assert target["valid"] and target["type"] == "MAINTAINS"
    before = client.get("/api/graph/node/s-billing").json()["risk"]["holder_count"]

    body = {"filename": sample["filename"], "entities": [e for e in p["entities"] if e["status"] == "new"],
            "relationships": [r for r in rels if r["valid"]]}
    first = client.post("/api/ingest/confirm", json=body).json()
    counts1 = client.get("/api/health").json()["counts"]
    second = client.post("/api/ingest/confirm", json=body).json()
    counts2 = client.get("/api/health").json()["counts"]
    assert first["relationships_created"] > 0
    assert second["relationships_created"] == 0 and second["nodes_created"] == 0
    assert counts1 == counts2
    after = client.get("/api/graph/node/s-billing").json()["risk"]["holder_count"]
    assert after == before + 1


def test_same_new_name_resolves_to_one_entity(client):
    text = "Reporting API depends on the Data Pipeline.\nReporting API is documented in Reporting Guide.\n"
    p = client.post("/api/ingest/preview", json={"filename": "n.md", "content": text}).json()
    assert [e["name"] for e in p["entities"]].count("Reporting API") == 1
    assert all(r["valid"] for r in p["relationships"])


def test_ingestion_rejects_bad_input(client):
    assert client.post("/api/ingest/preview", json={"filename": "x.exe", "content": "a"}).status_code == 400
    bad = {"filename": "f.md", "entities": [], "relationships": [{
        "source_id": "p-alex", "source_label": "Person", "type": "DROP_TABLE",
        "target_id": "s-billing", "target_label": "System"}]}
    assert client.post("/api/ingest/confirm", json=bad).status_code == 400
    csv = "source,relationship,target\nPriya Nair,KNOWS,Billing Engine\n"
    p = client.post("/api/ingest/preview", json={"filename": "t.csv", "content": csv}).json()
    assert p["relationships"][0]["type"] == "KNOWS"
