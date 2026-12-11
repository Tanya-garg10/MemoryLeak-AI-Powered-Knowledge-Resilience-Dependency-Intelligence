# MemoryLeak

**Never let critical knowledge disappear when people leave.**

MemoryLeak is a knowledge-resilience tool built for the Relate by Neo4j Hackathon. It stores people, systems, projects, documents and knowledge assets as a graph in [Relate](https://relatedb.ai), then uses graph traversal to find single points of knowledge failure, simulate a person becoming unavailable, and plan what to preserve first.

All demo data is **synthetic** (a fictional company, Northstar Labs). Risk scores are illustrative, rule-based assessments, not predictions about real people.

## Problem and solution

When the one person who understands a billing engine or a key-rotation procedure leaves, the knowledge leaves too, and keyword search over documents cannot reveal which systems quietly depend on that person. MemoryLeak models the relationships (who knows what, what requires what, what is documented where) and answers the question by traversing them.

## Features

| Area | What it does |
|---|---|
| Overview | KPIs, risk distribution, highest-risk items and dependencies, recent graph activity |
| Knowledge Graph | React Flow explorer of live Relate query results: zoom/pan, type filters, name search, node details, neighbor highlighting, N-hop exploration, verified/unverified edges |
| Risk Intelligence | Per-item score with every contributing factor listed (holders, criticality, documentation gap, dependents) |
| Loss Simulator | Pick a person; Cypher traversals find orphaned knowledge, downstream dependents and weak documentation. Read-only |
| Recovery Planner | Tasks (assign owner, add backup, document, handover, verify) with the graph entities that justify each one, suggested backups from shared skills/teams/projects |
| AI Assistant | Routes a question to parameterized, bounded Cypher and answers only from returned rows; shows entities, paths and the Cypher run |
| Data Sources | Upload `.md`/`.txt`/`.csv` or load samples, preview extracted relationships, approve or reject each, then import |

### Honest notes on "AI"
- Extraction and the assistant are **deterministic** (pattern matching plus graph queries). No LLM or API key is used or required. The assistant understands the question types listed in the UI; other questions get an explicit "I can't answer that from the graph".
- Extracted relationships are stored with `inferred=true` and their source file. They count as verified only after you approve them.

## Architecture

```
React + Vite + Tailwind + React Flow + Recharts  (frontend/, :5173)
        │  /api proxy
FastAPI (backend/app, :8000)
  routes/ → services/ (graph, risk, simulator, recovery, assistant, ingestion, dashboard)
        │  every database call
RelateClient: one dedicated worker thread owns the connection
        │
Relate directory store: data/relate-graph/
```

Relate connections are thread-affine and a directory store allows one writer process, so `RelateClient` funnels all queries through a single worker thread, and the backend must run as **one process** (do not use `--reload` or multiple workers).

## Graph schema

Nodes (all have a unique `id`): `Person`, `Team`, `KnowledgeAsset`, `Project`, `System`, `Repository`, `Document`, `Skill`, `Process`, `Decision`. Common properties: `name`, `description`, `category`, `importance`, `criticality`, `last_verified`, `documentation_status`, `source`, `confidence`, `synthetic`. Documents carry `completeness` (0 to 1). `ImportEvent` nodes record activity and are not part of the entity graph.

Relationships: `WORKS_IN`, `OWNS`, `MAINTAINS`, `KNOWS`, `DOCUMENTED_IN`, `DEPENDS_ON`, `IMPLEMENTS`, `CONTRIBUTES_TO`, `USES`, `REQUIRES`, `BACKED_BY`. Properties: `evidence`, `verified`, `verification_status`, `inferred`, `source`, `confidence`.

Meaning used by the analyzer:
- **Holder**: a `Person` with `KNOWS`/`OWNS`/`MAINTAINS` to a KnowledgeAsset, System or Process, or the target of its `BACKED_BY`. Only `verified=true` links count.
- **Dependent**: a Project/System/Process reaching an item through `DEPENDS_ON`/`REQUIRES`/`USES` within 3 hops.
- Uniqueness constraints on `id` per label plus `MERGE` keep repeated imports duplicate-free.

### Risk score (0 to 83)
`holders (0→40, 1→35, 2→8, 3+→0) + criticality×3 + (1−best document completeness)×20 + min(dependents,4)×2`. Levels: Critical ≥70, High ≥50, Medium ≥30, Low below. This is a transparent heuristic, not a statistical model.

## How Relate is used
Relate is the only graph store. The backend opens it with `relate.connect("<repo>/data/relate-graph")` (Directory mode), creates uniqueness constraints, seeds and imports with `MERGE` inside explicit transactions (rolled back on error), and answers every graph question with parameterized Cypher, including variable-length traversals such as:

```cypher
MATCH p=(x)-[:DEPENDS_ON|REQUIRES|USES*1..4]->(s)
WHERE s.id IN $sids AND (x:Project OR x:System OR x:Process) AND x.id <> s.id
RETURN s.id AS sid, x.id AS xid, length(p) AS hops, [n IN nodes(p) | n.name] AS names
ORDER BY hops LIMIT 400
```
Labels and relationship types cannot be Cypher parameters, so they are checked against a whitelist before being placed in a query string.

## Prerequisites
Python 3.11+ and Node.js 20+.

## Setup and run

```powershell
# Backend (from the repo root)
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

```powershell
# Frontend (second terminal)
cd frontend
npm install
npm run dev        # http://localhost:5173
```

On first start the empty store is seeded with the synthetic dataset (64 nodes including one activity event, 153 relationships). Set `MEMORYLEAK_AUTO_SEED=false` to disable. To reset, stop the backend and delete `data/relate-graph/`.

Configuration is via environment variables (see `.env.example`).

## Demo walkthrough
1. **Overview**: 4 Critical items. Payment Routing Rules, Warehouse ETL Schema Mapping and Token Signing Key Rotation each have one holder.
2. **Risk Intelligence**: compare *Billing Engine* (one holder, no documentation: Critical) with *Invoice Tax Calculation* (two holders, 95% documented: Low).
3. **Loss Simulator**: choose Alex Rivera. Four items are left with no verified holder, including Billing Engine and Month-End Close, and seven dependents are exposed.
4. **Recovery Planner**: scope "If Alex Rivera is unavailable" to see tasks and suggested backups with their reasons.
5. **Data Sources**: preview `orion-notes.md`, approve "Sofia Alvarez MAINTAINS Billing Engine", import, then return to Risk: Billing Engine drops from Critical to Medium. Importing again creates nothing new.
6. **AI Assistant**: "Which systems depend on Alex?" and expand "Cypher executed".

## Testing
```powershell
cd backend
python -m pytest
```
18 tests cover: seed counts, persistence across reopen and across a separate process, seed idempotency, the unique-id constraint, variable-length traversal, transaction rollback, access from 8 threads, risk differences between single and multiple holders, unverified links not reducing risk, non-mutating simulation, API endpoints, assistant answers, and duplicate-free repeated ingestion.

## API
`GET /api/health` · `GET /api/dashboard` · `GET /api/entities` · `GET /api/graph` · `GET /api/graph/node/{id}` · `GET /api/ingest/samples` · `POST /api/ingest/preview` · `POST /api/ingest/confirm` · `GET /api/risks` · `POST /api/simulate` · `GET /api/recovery-plan` · `POST /api/assistant/query` · `POST /api/admin/seed`

## Limitations
- Extraction handles simple "X verb Y" sentences and two CSV layouts; it is not general NLP.
- The assistant covers a fixed set of question types.
- Single backend process only (Relate directory stores have one writer).
- No authentication; intended for local demos.
- Repository/GitHub ingestion is not implemented.

## Screenshots
_Add screenshots here after running the app (Overview, Knowledge Graph, Loss Simulator)._

## Hackathon submission
- Relate mode: **Directory**, store path `data/relate-graph/`.
- Make the GitHub repository public and add the topics `relate` and `relate-neo4j-hackathon` (done in GitHub settings; not something the code can do).
