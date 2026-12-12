# MemoryLeak: 2-minute demo script

Target length: **2:00**. Voiceover is about 250 words, which is roughly 1:50 at a calm 135 words per minute, leaving a few seconds of slack for clicks. All numbers below are what the app shows with the fresh synthetic seed.

## Before you record

1. Reset to the clean seed. Stop the backend, delete `data/relate-graph/`, start it again (`cd backend`, `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`). The health check should say 64 nodes and 153 relationships.
2. Start the frontend (`cd frontend`, `npm run dev`) and open `http://localhost:5173/#/overview`.
3. Browser at 1440×900 or larger, zoom 100%, close other tabs, hide bookmarks.
4. Do one dry run. The import in scene 5 changes the data, so reset again before a second take.
5. Keep **scene order as written**: the simulation (scene 4) must come before the import (scene 5), because the import gives Billing Engine a second holder.

## Script

| Time | Screen | Voiceover |
|---|---|---|
| **0:00 to 0:15**<br>Hook | Overview page, already loaded. Slowly point at the coverage ring. | "When the one person who understands your billing system leaves, their knowledge leaves too. **MemoryLeak** finds these single points of failure by reading the relationships between people, systems and knowledge." |
| **0:15 to 0:35**<br>Overview | Hover the ring (45%), then the **Key-person concentration** card: Alex Rivera, 4 items. Then the four Critical items. | "This is a fictional company, Northstar Labs. Only 45 percent of its knowledge has two or more verified holders. Eleven of twenty items depend on a single person, and Alex Rivera is the sole holder of four of them. Everything here is a live query to Relate." |
| **0:35 to 0:55**<br>Graph | Click **Knowledge Graph**. Type `alex` in *Find a node*, press **Enter**. Click Alex's node, then click **Explore 2 hops**. | "Here is the graph, straight from Cypher. Colored dots are risk levels. Alex connects to billing, payment routing and month-end close, and I can walk outward through the dependencies, not just search for keywords." |
| **0:55 to 1:20**<br>Simulator | Click **Simulate loss** in the node panel (or **Loss Simulator**, then the Alex Rivera card). Show the score **32 / 100, Severe** and the **Blast radius** diagram. Click **Generate recovery plan**, expand the first P1 item for one second. | "What if Alex becomes unavailable? Relate traverses the graph: four knowledge areas are left with no verified holder, and seven projects and systems depend on them. The impact score is illustrative and read-only; nothing in the graph changes. The recovery plan names who could take over and why, from shared skills and teams." |
| **1:20 to 1:40**<br>Import | **Data Sources**, click the *Project Orion handover notes* sample. In the review table point at *Sofia Alvarez MAINTAINS Billing Engine*, marked **inferred**. Click **Import 5 approved**. Click **See updated risk**, filter `billing`, open **Billing Engine**. | "Now we fix it. I upload handover notes, and MemoryLeak extracts relationships deterministically. They're marked inferred and unverified until I approve them. After import, Billing Engine drops from Critical to Medium, because Sofia is now a verified second holder." |
| **1:40 to 1:52**<br>Assistant | **AI Assistant**. Click *Which systems depend on Alex?*. Expand **Cypher executed**. | "The assistant never guesses. Each question becomes parameterized Cypher against Relate, and the answer is built only from the returned rows. You can see the exact query." |
| **1:52 to 2:00**<br>Close | **Settings** page showing Relate 1.6.0, Directory mode, store path. | "MemoryLeak runs on Relate in Directory mode, persisting at `data/relate-graph`. Never let critical knowledge disappear when people leave." |

## Timing tips
- If you run long, cut the recovery-plan glance in scene 4 and the Cypher expand in scene 6.
- If you run short, add the **Risk Intelligence** heatmap (click a cell to filter) for 5 seconds between scenes 3 and 4.
- Speak the numbers slowly: 45%, four items, 32, seven, Critical to Medium.

## Claims to avoid on camera
- Do not say the AI is an LLM. Extraction and the assistant are deterministic by design.
- Say "illustrative", not "predicted". The risk and impact scores are rule-based, not statistical.
- Say "synthetic" or "fictional" for the Northstar Labs data.

## Fallback if something fails mid-take
- Blank page or error toast: confirm the backend is up (`http://127.0.0.1:8000/api/health`) and reload; the page you were on is kept in the URL.
- Numbers differ from the script: the store was changed by an earlier import. Reset it (step 1) and retake.
