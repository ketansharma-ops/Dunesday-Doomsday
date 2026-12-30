# DOOMSDAY — Autonomous Cyber Threat Intelligence & Response System

> **See the Threat. Understand the Attack. Contain the Damage.**

DOOMSDAY is a full-stack Security Operations Center (SOC) hackathon prototype combining real-time network monitoring, a stateful virtual network digital twin, a hybrid AI/ML intrusion detection engine (**Rule-Based Engine + Isolation Forest + Random Forest**), interactive topology visualization, incident correlation, simulated containment, an evidence-grounded AI Security Assistant, and Neon PostgreSQL persistence.

---

## Key Features

- **01 · Command Overview** — Real backend KPIs (Security Score, Critical Incidents, Devices, Connections, Threats, Directional Traffic), aggregated Apache ECharts canvas charts, time-range & severity filtering, and recent threat feed.
- **02 · Live Network Monitoring** — Unified metadata-only packet collector supporting **Scapy live capture** (no payloads stored) and **Simulation Mode** streaming into the exact same bounded-queue detection pipeline. Virtualized event table (`@tanstack/react-virtual`) with IP, port, protocol, mode, and suspicious-only filters.
- **03 · Network Topology** — Interactive React Flow graph showing normal, suspicious (`#FFF700`), high-risk (`#B91C1C`), and isolated (`#171717` dashed) hosts, animated attack edges, search/risk filters, inspector drawer, and one-click containment.
- **04 · Threat Intelligence** — Paginated detection ledger with CSV export and an **Explainable Detection (XAI)** panel showing score breakdown, triggered rules, Isolation Forest anomaly score, and Random Forest class probabilities.
- **05 · Incident Management** — Automatic correlation grouping related detections by source IP and threat category. Status triage (`new`, `investigating`, `contained`, `resolved`, `false_positive`), persistent analyst notes, linked evidence, response history, and downloadable incident report.
- **06 · Response Center** — Risk-prioritized recommendations, simulated IP blocking & device isolation, **Live Mode safety guard** (recommendation-only by default), full audit log, and before-and-after risk comparison.
- **07 · Simulation Lab / Digital Twin** — Stateful 12-host virtual subnet (`10.0.1.0/24`), custom host management, continuous background traffic, intensity/speed sliders, controlled attack scenarios (Normal, Port Scan, DoS Flood, Brute Force, Suspicious Beaconing, **The Compromised Device**), and **NetworkX What-If Analysis**.
- **08 · AI Security Assistant** — Retrieves verified telemetry straight from PostgreSQL without inventing IPs, threats, or metrics. Works out of the box with zero API keys (rule-grounded engine), and optionally upgrades phrasing when `OPENAI_API_KEY` is configured.
- **09 · Model Analytics** — Displays real measured Scikit-learn metrics (accuracy, precision, recall, F1, false-positive rate, inference latency), confusion matrix heatmap, prediction distribution, dataset provenance, and one-click retraining.
- **10 · Settings & Rule Engine** — Live editable detection rule thresholds & toggles synced immediately with the running fusion engine, runtime diagnostics, and system audit logs.
- **Built-in Onboarding Guide (`? GUIDE`)** — Auto-opening field guide for first-time or returning (7+ days) visitors, plus an always-accessible header button with 3 tabs: *How It Works*, searchable *Feature Map (10)*, and *Modes & FAQ*.
- **Persistent Light & Dark Mode** — Header `Sun / Moon` toggle built in the exact Charcoal, Warm Stone & Industrial Gold palette, syncing ECharts canvases and React Flow topology automatically.

---

## Architecture

```
Scapy Live Collector ─┐
Local Network Agent ──┼──► CommonPacketEvent ──► Bounded Queue Pipeline
Virtual Twin Sim ─────┘                            │
                                                   ▼
                                          Flow Feature Extractor (10 features)
                                                   │
                          ┌────────────────────────┼────────────────────────┐
                          ▼                        ▼                        ▼
                 Rule-Based Engine         Isolation Forest          Random Forest
                          └────────────────────────┼────────────────────────┘
                                                   ▼
                                        Detection Fusion & Risk Score (0–100)
                                                   │
                          ┌────────────────────────┴────────────────────────┐
                          ▼                                                 ▼
             Neon PostgreSQL (SQLAlchemy + Alembic)             WebSocket Batched Stream
```

### Technology Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Radix UI primitives, TanStack Query, TanStack Virtual, Zustand, React Router, Apache ECharts (canvas), React Flow, Lucide React
- **Backend:** Python 3.13, FastAPI, Pydantic, SQLAlchemy 2, Alembic, WebSockets, NetworkX
- **Database:** Neon PostgreSQL (Free Tier) via `psycopg[binary]` v3 (pooled URL for traffic, direct unpooled URL for Alembic migrations); SQLite supported for offline tests
- **AI/ML:** Scikit-learn (`RandomForestClassifier`, `IsolationForest`, `StandardScaler`), Joblib
- **Monitoring:** Scapy (metadata-only; payloads excluded)
- **Testing:** Pytest, Vitest, Testing Library

---

## Visual Design System

Clean executive SOC palette matched directly to the DOOMSDAY presentation deck (**Navy Blue + Royal Blue + Off White**), with a persistent Light / Dark Mode toggle:

| Token | Hex | Usage |
|---|---|---|
| Royal Blue | `#1657D7` | Primary accent, active nav, CTAs, highlights |
| Navy Blue | `#0F254A` | Sidebar, headings, dark panels, modal headers |
| Off White | `#F3F6FB` | Main light canvas & drafting grid |
| Light Steel Blue | `#E2EAF5` | Card headers, subtle surfaces, secondary buttons |
| Powder Blue | `#CEDDF2` | Secondary panels, dividers, borders |
| Sky Blue | `#B7D7FE` | Accent highlights & dark-panel indicators |
| Pale Blue | `#DBECFE` | Info panels & selected table rows |
| Slate Blue | `#3E5775` | Body & secondary text |
| Muted Blue | `#ACBED2` | Input borders & structural hairlines |
| Ice Blue | `#E3EEFF` | Secondary text on dark panels |
| White | `#FFFFFF` | Card surfaces & text on dark backgrounds |

Typography: **Space Grotesk** (headings), **Inter** (body), **IBM Plex Mono** (IPs, IDs, timestamps, metrics).

---

## Quick Start (Local Mode)

### 1. Prerequisites
- Python 3.11–3.13
- Node.js 20+
- Optional: Npcap (Windows) or `libpcap` + capture privileges for **Live Mode** (Simulation Mode works everywhere with zero drivers).

### 2. Environment Setup
```bash
cp .env.example .env
# Set DATABASE_URL (pooled) and DATABASE_URL_UNPOOLED (direct) to your Neon Postgres instance
# OR for completely offline local usage:
# DATABASE_URL=sqlite:///./doomsday_local.db
```

### 3. Backend Setup & Migration
```bash
python -m venv backend/.venv
# Windows PowerShell:
backend\.venv\Scripts\pip install -r requirements.txt
backend\.venv\Scripts\alembic upgrade head

# Start FastAPI server:
backend\.venv\Scripts\uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```
Swagger API docs are served at `http://127.0.0.1:8000/docs`.

### 4. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173`.

### 5. Train ML Models
Either click **Retrain Models** in `09 Model Analytics`, call `POST /api/models/train`, or run:
```bash
backend\.venv\Scripts\python -c "from backend.app.db.session import SessionLocal; from backend.app.services.seeder import run_training_and_persist; db=SessionLocal(); print(run_training_and_persist(db)); db.close()"
```

#### Using CIC-IDS2017 / CSE-CIC-IDS2018 Datasets
Download a CSV split from the official Canadian Institute for Cybersecurity portal and place it inside `backend/data/` (gitignored), or pass `dataset_path` to `POST /api/models/train`. When no external CSV is present, DOOMSDAY falls back to a deterministic 2,400-flow synthetic benchmark dataset (`Synthetic-NetFlow-Benchmark (Local Dev)`) and explicitly labels it in the UI so metrics are never misrepresented.

---

## Demonstration Scenario: "THE COMPROMISED DEVICE"

1. Go to **07 Simulation Lab** → click **Execute Scenario** on **THE COMPROMISED DEVICE** (or click **Trigger Demo Attack** on **01 Overview**).
2. Inspect the attack in **04 Threat Intelligence** to view the triggered rules, Isolation Forest anomaly score, Random Forest probabilities, and fusion breakdown.
3. Open the auto-created incident in **05 Incidents**, review evidence, and add an analyst note.
4. Go to **08 AI Assistant** and ask: *"Why was 10.0.1.66 flagged?"*
5. Open **03 Network Map** or **06 Response Center** and click **Isolate Device**.
6. Verify the dashed `ISOLATED` host state, `CONTAINED` incident status, audit log record, and before/after risk drop.

---

## Testing

```bash
# Backend integration & ML unit tests (isolated SQLite test DB)
backend\.venv\Scripts\pytest -v

# Frontend unit tests
cd frontend && npx vitest run

# Frontend typecheck & production build
cd frontend && npm run build
```

---

## Deployment Architecture

1. **Local Mode (Zero Cost):** Run FastAPI + React locally with Neon Free or SQLite. Full Scapy live capture + Simulation Mode.
2. **Public Demo Mode:** Deploy `frontend/dist` to **Cloudflare Pages** (`_redirects` included for SPA routing), optional FastAPI backend on **Render Free** (`render.yaml` included), and database on **Neon PostgreSQL Free**. Note: Render Free spins down when idle — the frontend handles retries gracefully.
3. **Hybrid Mode:** Run `agent/local_agent.py` locally with Scapy to ship metadata-only batches to a remote backend via `POST /api/agent/ingest` protected by `AGENT_AUTH_TOKEN`.

```bash
backend\.venv\Scripts\python agent/local_agent.py --backend https://your-api.example.com --token $AGENT_AUTH_TOKEN
```

---

## Key API Endpoints

- `GET /api/health` · `GET /api/system/status` · `GET /api/system/interfaces` · `GET /api/audit-logs`
- `GET /api/monitoring/status` · `POST /api/monitoring/start` · `POST /api/monitoring/stop` · `GET /api/monitoring/events`
- `GET /api/devices` · `GET /api/devices/topology` · `GET /api/devices/{id}` · `GET /api/devices/{id}/connections` · `GET /api/devices/{id}/threats`
- `GET /api/threats` · `GET /api/threats/{id}` · `GET /api/threats/statistics` · `GET /api/threats/export`
- `GET /api/incidents` · `GET /api/incidents/{id}` · `PATCH /api/incidents/{id}` · `POST /api/incidents/{id}/notes`
- `GET /api/responses` · `POST /api/responses/isolate` · `POST /api/responses/release` · `POST /api/responses/block` · `GET /api/responses/history`
- `GET /api/simulation/state` · `POST /api/simulation/start` · `POST /api/simulation/stop` · `POST /api/simulation/reset` · `POST /api/simulation/devices` · `POST /api/simulation/scenarios` · `POST /api/simulation/what-if`
- `GET /api/models` · `GET /api/models/metrics` · `POST /api/models/train`
- `GET /api/rules` · `PATCH /api/rules/{rule_id}`
- `POST /api/assistant/query`
- `GET /api/analytics/overview` · `GET /api/analytics/traffic` · `GET /api/analytics/threats` · `GET /api/analytics/risk`
- `POST /api/agent/ingest` · `WS /ws/stream`

---

## Security Policy & Limitations

- Packet **payloads are never captured or stored** by default.
- **Live network mode is recommendation-only by default.** Actual blocking/isolation never happens automatically.
- Do not commit `.env`, API keys, or large CIC-IDS CSV datasets.
- Live Scapy capture on Windows requires Npcap installed and appropriate privileges; cloud hosts cannot inspect your laptop's NIC directly.
- When no external CIC-IDS CSV is supplied, ML metrics reflect the clearly labeled synthetic benchmark holdout split — not production network accuracy.

---

## Free-Tier Notes

- **Neon Free:** Scale-to-zero after 5 minutes idle; keep queries paginated and batched.
- **Render Free:** Cold-start delay after inactivity; no persistent local disk relied upon.
- **Cloudflare Pages Free:** Static SPA hosting with `_redirects` fallback.
- **No paid API keys required** for any core feature.
