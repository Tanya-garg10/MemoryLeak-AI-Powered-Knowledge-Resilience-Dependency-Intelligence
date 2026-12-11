# MemoryLeak

### AI-powered knowledge resilience and dependency intelligence

**Never let critical knowledge disappear when people leave.**

![Relate](https://img.shields.io/badge/graph%20db-Relate%201.6-22d3ee)
![Mode](https://img.shields.io/badge/storage-Directory-0d1628)
![FastAPI](https://img.shields.io/badge/backend-FastAPI-009688)
![React](https://img.shields.io/badge/frontend-React%20%2B%20Vite-61dafb)
![Tests](https://img.shields.io/badge/tests-18%20passing-34d399)

Built for the **Relate by Neo4j Hackathon**. All demo data is **synthetic** (a fictional company, Northstar Labs). Risk scores are illustrative, rule-based assessments, not predictions about real people.

---

## Contents
[The problem](#the-problem) · [What it does](#what-it-does) · [Quick start](#quick-start) · [Demo walkthrough](#demo-walkthrough) · [How Relate is used](#how-relate-is-used) · [Graph schema](#graph-schema) · [Risk scoring](#risk-scoring) · [Architecture](#architecture) · [API](#api) · [Testing](#testing) · [Limitations](#limitations)

---

## The problem
When the one person who understands the billing engine or the key-rotation procedure leaves, that knowledge leaves with them. Keyword search over documents cannot show which systems quietly depend on that person. The answer lives in the **relationships**: who knows what, what requires what, what is documented where.

## What it does

| Page | Purpose |
|---|---|
| **Overview** | KPIs, risk distribution, highest-risk items and dependencies, recent graph activity |
| **Knowledge Graph** | Interactive React Flow map of live Relate query results. Zoom, pan, type filters, search, node details, neighbor highlighting, N-hop exploration. Dashed edges are unverified |
| **Risk Intelligence** | Every item scored Critical / High / Medium / Low, with each contributing factor shown |
| **Loss Simulator** | Pick a person and see which knowledge is left with no verified holder, what depends on it, and what is weakly documented. Read-only |
| **Recovery Planner** | Prioritized tasks (assign owner, add backup, document, hand over, verify) citing the graph entities behind each one, plus suggested backup people |
| **AI Assistant** | Turns a question into parameterized Cypher, answers only from the returned rows, and shows the entities, paths and queries used |
| **Data Sources** | Upload `.md`, `.txt` or `.csv`, preview the extracted relationships, approve or reject each, then import |

### About the "AI"
- Extraction and the assistant are **deterministic** (pattern matching plus graph queries). No LLM and no API key are needed or used.
- The assistant understands a fixed set of question types. For anything else it says it cannot answer from the graph.
- Extracted relationships are stored as `inferred=true` with their source file, and count as verified only after a human approves them.

---

## Quick start

**Prerequisites:** Python 3.11+ and Node.js 20+.

**1. Backend** (from the repository root)
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
cd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

**2. Frontend** (second terminal)
```powershell
cd frontend
npm install
npm run dev
```
Open **http://localhost:5173**.

On first start the empty store is seeded with the synthetic dataset: 64 nodes (including one activity event) and 153 relationships. To reset, stop the backend and delete `data/relate-graph/`.

> Run the backend as a **single process** (no `--reload`, no multiple workers). A Relate directory store allows one writer.

Settings are environment variables, see [`.env.example`](.env.example):

| Variable | Default | Meaning |
|---|---|---|
| `MEMORYLEAK_DB_PATH` | `data/relate-graph` | Relate directory store (relative to repo root) |
| `MEMORYLEAK_AUTO_SEED` | `true` | Load the synthetic data when the store is empty |
| `MEMORYLEAK_CORS` | `http://localhost:5173,...` | Allowed browser origins |

---

## Demo walkthrough

1. **Overview**: four items are rated Critical, for example *Payment Routing Rules* and *Warehouse ETL Schema Mapping*, each with a single holder.
2. **Risk Intelligence**: compare *Billing Engine* (one holder, no documentation: Critical) with *Invoice Tax Calculation* (two holders, 95% documented: Low). Expand a row to see the factor breakdown.
3. **Loss Simulator**: choose *Alex Rivera*. Four items are left with no verified holder, including Billing Engine and Month-End Close, and seven projects, systems and processes are exposed.
4. **Recovery Planner**: set the scope to "If Alex Rivera is unavailable" for tasks and suggested backups with reasons.
5. **Data Sources**: preview `orion-notes.md`, approve *Sofia Alvarez MAINTAINS Billing Engine* and import. Back in Risk Intelligence, Billing Engine drops from Critical to Medium. Importing the same file again adds nothing.
6. **AI Assistant**: ask "Which systems depend on Alex?" and expand "Cypher executed".

---

## How Relate is used

Relate is the only graph store. It runs embedded in the backend process, in **Directory** mode, at `data/relate-graph/`.

- The store is opened with `relate.connect("<repo>/data/relate-graph")` and keeps its data across restarts.
- Uniqueness constraints on `id` plus `MERGE` keep repeated seeds and imports free of duplicates.
- Multi-step writes (seed, import) run in explicit transactions and roll back on error.
- Every graph question is parameterized Cypher, including variable-length traversals:

```cypher
MATCH p=(x)-[:DEPENDS_ON|REQUIRES|USES*1..4]->(s)
WHERE s.id IN $sids AND (x:Project OR x:System OR x:Process) AND x.id <> s.id
RETURN s.id AS sid, x.id AS xid, length(p) AS hops, [n IN nodes(p) | n.name] AS names
ORDER BY hops LIMIT 400
```

- Labels and relationship types cannot be Cypher parameters, so they are checked against a whitelist before being placed in a query string.
- A Relate connection belongs to the thread that opened it. `RelateClient` therefore sends every call through one dedicated worker thread, which makes it safe under FastAPI's thread pool.

---

## Graph schema

**Nodes** (each has a unique `id`): `Person`, `Team`, `KnowledgeAsset`, `Project`, `System`, `Repository`, `Document`, `Skill`, `Process`, `Decision`.
Common properties: `name`, `description`, `category`, `importance`, `criticality`, `last_verified`, `documentation_status`, `source`, `confidence`, `synthetic`. Documents also carry `completeness` (0 to 1). `ImportEvent` nodes log activity and are not part of the entity graph.

**Relationships:** `WORKS_IN`, `OWNS`, `MAINTAINS`, `KNOWS`, `DOCUMENTED_IN`, `DEPENDS_ON`, `IMPLEMENTS`, `CONTRIBUTES_TO`, `USES`, `REQUIRES`, `BACKED_BY`.
Properties: `evidence`, `verified`, `verification_status`, `inferred`, `source`, `confidence`.

**How the analyzer reads the graph**
- **Holder:** a `Person` with `KNOWS`, `OWNS` or `MAINTAINS` to a KnowledgeAsset, System or Process, or the target of its `BACKED_BY`. Only `verified=true` links count.
- **Dependent:** a Project, System or Process that reaches the item through `DEPENDS_ON`, `REQUIRES` or `USES` within 3 hops.

---

## Risk scoring

The score runs from 0 to 83 and is a transparent heuristic, not a statistical model.

| Factor | Points |
|---|---|
| Verified holders | 0 holders: 40 · 1: 35 · 2: 8 · 3 or more: 0 |
| Criticality | criticality (1 to 5) × 3 |
| Documentation gap | (1 − best linked document completeness) × 20 |
| Dependents | min(dependents, 4) × 2 |

**Levels:** Critical ≥ 70 · High ≥ 50 · Medium ≥ 30 · Low below 30.

The simulator's impact score is the share of the organization's weighted knowledge left uncovered (weight = criticality × (2 − documentation coverage)), counting orphaned items fully and items left with one holder at 25%.

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite + Tailwind<br/>React Flow, Recharts"] -->|/api| API["FastAPI routes"]
  API --> SVC["Services<br/>graph, risk, simulator,<br/>recovery, assistant, ingestion"]
  SVC --> CLIENT["RelateClient<br/>single worker thread"]
  CLIENT --> DB[("Relate directory store<br/>data/relate-graph/")]
```

```
backend/app/
  main.py, config.py
  database/   relate_client.py  schema.py  seed.py  writes.py
  services/   graph_service  risk_analyzer  simulator  recovery_planner
              assistant  ingestion  dashboard
  routes/api.py   models/schemas.py
backend/tests/
frontend/src/     App.tsx  api.ts  ui.tsx  pages/
```

---

## API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Relate version, mode, store path, counts |
| GET | `/api/dashboard` | KPIs, risk distribution, top risks, activity |
| GET | `/api/entities` | List or search nodes |
| GET | `/api/graph` | Nodes and edges, optional `center` and `hops` |
| GET | `/api/graph/node/{id}` | Node details, relationships, risk |
| GET | `/api/risks` | Scored items, filter by `level` and `type` |
| POST | `/api/simulate` | Loss simulation for a person |
| GET | `/api/recovery-plan` | Plan for the organization or one person |
| POST | `/api/assistant/query` | Graph-grounded answer |
| GET | `/api/ingest/samples` | Sample files |
| POST | `/api/ingest/preview` | Extract relationships for review |
| POST | `/api/ingest/confirm` | Import approved relationships |
| POST | `/api/admin/seed` | Re-apply the synthetic dataset (idempotent) |

---

## Testing
```powershell
cd backend
python -m pytest
```
18 tests cover: seed counts, persistence across reopen and across a separate process, seed idempotency, the unique-id constraint, variable-length traversal, transaction rollback, access from multiple threads, single versus multiple holders, unverified links not reducing risk, non-mutating simulation, the API endpoints, assistant answers, and duplicate-free repeated imports.

---

## Limitations
- Extraction handles simple "X verb Y" sentences and two CSV layouts. It is not general language understanding.
- The assistant covers a fixed set of question types.
- One backend process only, because a Relate directory store has a single writer.
- No authentication. It is meant for local demos.
- GitHub or repository ingestion is not implemented.

---

## Screenshots
_Add screenshots here: Overview, Knowledge Graph, Loss Simulator._

---

## Hackathon submission
- **Relate mode:** Directory
- **Persistent store path:** `data/relate-graph/`
- **Why Directory mode:** it keeps an inspectable knowledge graph of people, systems, projects and knowledge assets that survives restarts, which lets MemoryLeak run dependency analysis and find single points of knowledge failure.
