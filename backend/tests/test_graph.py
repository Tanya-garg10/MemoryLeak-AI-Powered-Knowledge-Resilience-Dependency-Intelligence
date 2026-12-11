import subprocess
import sys
import textwrap
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest

from app.database import seed
from app.database.relate_client import GraphError, RelateClient
from app.services import graph_service, risk_analyzer, simulator

EXPECTED_NODES = 64   # 63 entities + 1 ImportEvent
EXPECTED_RELS = 153


def test_seed_counts(db):
    assert db.counts() == {"nodes": EXPECTED_NODES, "relationships": EXPECTED_RELS}
    c = graph_service.label_counts(db)
    assert (c["Person"], c["Team"], c["Project"], c["System"], c["KnowledgeAsset"]) == (8, 4, 6, 5, 12)
    assert c["Document"] >= 8


def test_persistence_across_reopen(tmp_path):
    path = tmp_path / "graph"
    a = RelateClient(path)
    a.open()
    seed.seed(a)
    before = a.counts()
    a.close()
    b = RelateClient(path)
    b.open()
    assert b.counts() == before == {"nodes": EXPECTED_NODES, "relationships": EXPECTED_RELS}
    b.close()


def test_persistence_across_process_restart(tmp_path):
    path = tmp_path / "graph"
    a = RelateClient(path)
    a.open()
    seed.seed(a)
    a.close()
    code = textwrap.dedent(f"""
        import sys; sys.path.insert(0, {str(Path(__file__).resolve().parents[1])!r})
        from app.database.relate_client import RelateClient
        c = RelateClient({str(path)!r}); c.open(); print(c.counts()); c.close()
    """)
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=True).stdout
    assert str(EXPECTED_NODES) in out and str(EXPECTED_RELS) in out


def test_seed_is_idempotent(db):
    before = db.counts()
    counters = seed.seed(db)
    assert db.counts() == before
    assert counters["nodes_created"] == 0 and counters["relationships_created"] == 0


def test_unique_id_constraint_rejects_duplicates(db):
    with pytest.raises(GraphError):
        db.query("CREATE (:Person {id: 'p-alex', name: 'Impostor'})")
    assert db.counts()["nodes"] == EXPECTED_NODES


def test_variable_length_traversal(db):
    rows = db.query(
        "MATCH p=(a:Person {id: $id})-[:MAINTAINS|KNOWS|OWNS*1..2]->(x) "
        "WHERE x:System OR x:KnowledgeAsset RETURN DISTINCT x.id AS id, length(p) AS hops",
        {"id": "p-alex"})
    ids = {r["id"] for r in rows}
    assert {"s-billing", "ka-billing-reconcile", "ka-payment-routing"} <= ids


def test_transaction_rolls_back_on_error(db):
    before = db.counts()
    with pytest.raises(GraphError):
        db.write_tx([("CREATE (:Person {id: 'p-new', name: 'New'})", {}),
                     ("CREATE (:Person {id: 'p-alex', name: 'dup'})", {})])
    assert db.counts() == before


def test_concurrent_access_from_many_threads(db):
    def work(_):
        return db.query("MATCH (n:Person) RETURN count(n) AS c")[0]["c"]
    with ThreadPoolExecutor(8) as pool:
        assert set(pool.map(work, range(40))) == {8}


def test_risk_distinguishes_single_holder_from_backups(db):
    items = {r["id"]: r for r in risk_analyzer.analyze_all(graph_service.subject_facts(db))}
    billing, tax = items["s-billing"], items["ka-invoice-tax"]
    assert billing["holder_count"] == 1 and billing["level"] == "Critical"
    assert tax["holder_count"] == 2 and tax["level"] in ("Low", "Medium")
    assert billing["score"] > tax["score"]
    assert sum(f["points"] for f in billing["factors"]) == billing["score"]


def test_unverified_backup_does_not_reduce_risk(db):
    fs = items = {r["id"]: r for r in risk_analyzer.analyze_all(graph_service.subject_facts(db))}["ka-feature-store"]
    assert fs["holder_count"] == 1
    assert [h["pid"] for h in fs["unverified_holders"]] == ["p-marcus"]


def test_simulation_finds_orphans_and_does_not_mutate(db):
    before = db.counts()
    sim = simulator.simulate(db, "p-alex")
    assert db.counts() == before
    status = {a["id"]: a["status"] for a in sim["affected"]}
    assert status["s-billing"] == "orphaned"
    assert status["ka-payment-routing"] == "orphaned"
    assert status["s-gateway"] == "single_remaining"
    assert status["ka-invoice-tax"] == "single_remaining"
    assert "pr-subscriptions" in {d["id"] for d in sim["dependents"]}
    assert sim["impact"]["score"] > simulator.simulate(db, "p-sofia")["impact"]["score"]
    assert simulator.simulate(db, "p-missing") is None
