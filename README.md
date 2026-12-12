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

Relate is the **only** graph store. It is an embedded engine (the `relate-db` Python package, imported as `relate`) that runs inside the backend process. There is no separate database server.

### Storage mode: Directory, at `data/relate-graph/`

Relate can open a store in three ways. MemoryLeak uses **Directory**.

| Mode | How it opens | Persists after exit | Fit for MemoryLeak |
|---|---|---|---|
| In memory | `relate.connect(":memory:")` | No | Rejected. The graph would vanish on every restart, and the whole point is a durable knowledge graph. |
| Single file | `relate.connect("graph.rl")` | Yes | Workable, but a running backend locks the file, so you cannot query it from a second process. |
| **Directory** | `relate.connect("data/relate-graph")` | Yes | **Chosen.** |

**Why Directory**
1. **The graph survives restarts.** Verified: data imported through the API was still present, with the same counts, after restarting the backend (see Testing).
2. **You can inspect it while the app runs.** A Directory store can be opened with `read_only=True` next to the live writer, so you can run ad-hoc Cypher against the same graph during a demo or debugging. This was checked against the running backend: the read-only open returned the live node count, a write was refused, and a second writer was refused. The Relate docs state that a single `.rl` store does not allow this.
3. **The data is a readable layout on disk**: a `manifest.json`, Parquet snapshot files under `nodes/` and `relationships/`, and a write-ahead log in `wal/`.

**Trade-off.** A file-backed store allows exactly one writing process, so MemoryLeak runs as a single backend process (no `--reload`, no multiple workers). That is fine for this app, and it is why all database access goes through one worker thread.

### What the graph is used for
- **Persistence and identity:** uniqueness constraints on `id` plus `MERGE` keep repeated seeds and imports free of duplicates.
- **Atomic writes:** multi-step writes (seed, import) run in explicit transactions and roll back on error.
- **Traversal, the reason a graph database is needed:** finding what depends on a person's knowledge means following chains of relationships of unknown depth, which keyword search cannot do. For example:

```cypher
MATCH p=(x)-[:DEPENDS_ON|REQUIRES|USES*1..4]->(s)
WHERE s.id IN $sids AND (x:Project OR x:System OR x:Process) AND x.id <> s.id
RETURN s.id AS sid, x.id AS xid, length(p) AS hops, [n IN nodes(p) | n.name] AS names
ORDER BY hops LIMIT 400
```

- **Safety:** every query is parameterized. Labels and relationship types cannot be Cypher parameters, so they are checked against a whitelist before being placed in a query string.
- **Thread safety:** a Relate connection belongs to the thread that opened it, so `RelateClient` sends every call through one dedicated worker thread, which makes it safe under FastAPI's thread pool.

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

## License
Released under the [MIT License](LICENSE).

---

## Screenshots
Captured from the running app with the synthetic Northstar Labs data.

| | |
|---|---|
| ![Overview](docs/screenshots/overview.png)<br>**Overview** | ![Knowledge graph](docs/screenshots/knowledge-graph.png)<br>**Knowledge graph** (Alex Rivera, 2 hops) |
| ![Risk intelligence](docs/screenshots/risk-intelligence.png)<br>**Risk intelligence** | ![Loss simulator](docs/screenshots/loss-simulator.png)<br>**Loss simulator** |
| ![Recovery planner](docs/screenshots/recovery-planner.png)<br>**Recovery planner** | ![AI assistant](docs/screenshots/ai-assistant.png)<br>**AI assistant** |

---

## Hackathon submission
- **Relate mode:** Directory
- **Persistent store path:** `data/relate-graph/`
- **Why Directory mode:** it keeps a durable knowledge graph of people, systems, projects and knowledge assets that survives restarts, and it can be opened read-only beside the running app for inspection. That lets MemoryLeak run multi-hop dependency analysis and find single points of knowledge failure. Details in [How Relate is used](#how-relate-is-used).
