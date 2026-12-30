# ATLAS — AI Knowledge Graph Navigator

**Navigate the universe of knowledge.**

ATLAS is a cinematic AI-powered knowledge discovery platform combining an interactive Three.js / React Three Fiber 3D experience, a true 3D XYZ knowledge graph, a preserved 2D Cytoscape.js graph view, and a FastAPI ingestion pipeline powered by local **Ollama** (`qwen2.5:3b` + `nomic-embed-text`) and **Neon PostgreSQL + `pgvector`**.

---

## Features

### Frontend (`src/`)
- **Cinematic 3D Neural Universe**: Procedural 3-shell spherical network (240 neural nodes + 1,800 ambient cosmic particles on desktop, tiered for tablet/mobile) with custom GLSL shaders, traveling synaptic pulses, volumetric core glow, Drei `<Float>` gyroscope rings, smooth camera parallax, `IntersectionObserver` pausing, and `prefers-reduced-motion` support.
- **Custom Interactive Cursor**: Interpolated dot + crisp trailing ring with contextual modes (`button`, `link`, `card`, `graph`), unscaled text badges (`EXPLORE`, `INSPECT`, `ORBIT`, `ENTER`), press compression, and automatic touch-device hiding.
- **Floating Glass Navigation & Scroll Experience**: Lenis smooth scrolling synced with GSAP `ScrollTrigger`, deterministic scroll-spy (`Discover` → `Features` → `Experience` → `Technology`), scroll-progress hairline, and responsive mobile drawer.
- **True 3D Knowledge Graph (`KnowledgeGraph3D.tsx`)**: Real XYZ coordinates, directional-lit dimensional 3D orbs, native WebGL high-DPI `THREE.Sprite` labels, curved 3D relationship edges with circular glowing GLSL energy pulses, `OrbitControls`, idle mouse parallax, raycasting hover/click, camera focus transitions, neighbor illumination + unrelated dimming, acronym-aware search (`RAG`, `LLM`, `AI`, etc.), and a docked `3D Node Inspector` with provenance tracking.
- **Preserved 2D Cytoscape View (`KnowledgeGraph.tsx`)**: Toggle seamlessly between `3D Universe` and `2D Cytoscape` (`Constellation`, `Force`, and `Orbit` layouts, zoom/fit/reset, animated dashed highlight edges, hover tooltips).
- **Document Upload & Semantic Search (`DocumentUploadPanel.tsx`)**: Multi-file drag-and-drop for PDF, DOCX, TXT, and Markdown with real XHR upload progress, live dependency health badges (`PostgreSQL` + `Ollama`), status polling, deletion, and `pgvector` cosine search. Explicitly displays `DEMO DATASET` when no live database data exists—never mocks uploads or AI extraction.

### Backend (`backend/`)
- **FastAPI REST API** (`backend/app/main.py` & `backend/app/services/v2_routes.py`):
  - `GET /api/health` — Live PostgreSQL/`pgvector` and Ollama model status (public).
  - `POST /api/documents/upload` — Multipart multi-file upload (`.pdf`, `.docx`, `.txt`, `.md`, `.zip`) with workspace isolation, SHA-256 content hash, collection & tag metadata, and zip-bomb/traversal defenses.
  - `GET /api/documents` / `GET /api/documents/{id}` / `POST /api/documents/{id}/extract-graph` / `DELETE /api/documents/{id}` — Workspace-scoped status, re-extraction, and cascading deletion preserving shared entities.
  - `GET /api/graph` — Returns live extracted entities (with XYZ coords and source document provenance) and typed relationships.
  - `POST /api/search` — Semantic retrieval using `pgvector` cosine distance (`<=>`).
  - **ATLAS v2.0 (`/api/v2/*`)**: filtered graph + facets, relationship provenance inspector, duplicate candidate scoring (`pgvector` SQL), reversible manual entity merge/separate, domain & community clustering, BFS shortest path, experimental knowledge gap detection (`pgvector` SQL), natural-language graph explorer, collections CRUD, document metadata/versioning/reprocessing, and safe deletion.
- **Security**: Optional `API_KEY` authentication (`X-API-Key` or `Authorization: Bearer`) across all v1 & v2 data endpoints, per-workspace isolation (`X-Atlas-Workspace`, including `UNIQUE (workspace_id, normalized_name)`), UUID validation, filename sanitization, explicit CORS methods/headers, and credential redaction via `sanitize_db_error()`.
- **Real Ingestion Pipeline**: `pypdf` / `python-docx` / plain text extraction → sentence-aware overlapping chunker → Ollama `nomic-embed-text` (`768`-dim embeddings) → Ollama `qwen2.5:3b` strict JSON-schema entity & relationship extraction → deterministic 3D force-directed XYZ layout → PostgreSQL + `pgvector` HNSW indexes.
- **Neon PostgreSQL Ready**: `psycopg_pool.ConnectionPool` tuned for scale-to-zero (`min_size=0`, `connect_timeout=12`), automatic `sslmode=require` on `*.neon.tech`, `prepare_threshold=None` on `-pooler` endpoints, optional `DATABASE_URL_UNPOOLED` for direct DDL migrations, and `sanitize_db_error()` credential redaction.

---

## Project Structure

```text
Atlas/
├── src/
│   ├── app/                  # Next.js App Router layout, page, globals.css
│   ├── components/
│   │   ├── 3d/               # NeuralNetwork, FloatingParticles, NeuralCanvas
│   │   ├── graph/            # KnowledgeGraph3D, KnowledgeGraph (2D), GraphControls, DocumentUploadPanel
│   │   ├── layout/           # Navbar, Footer
│   │   ├── providers/        # SmoothScrollProvider (Lenis + GSAP)
│   │   ├── sections/         # Hero, Features, GraphShowcase, Technology, FinalCTA
│   │   └── ui/               # CustomCursor, MagneticButton, GlassCard, SectionHeading, LoadingScreen, AtlasLogo
│   ├── hooks/                # useMediaProfile, useMousePosition, useReducedMotion
│   └── lib/                  # api.ts, graph-types.ts, graph-data.ts, animations.ts, utils.ts
├── backend/
│   ├── app/
│   │   ├── migrations/       # 001_init.sql (pgvector + 6 tables + HNSW indexes)
│   │   ├── services/         # parser.py, chunker.py, ollama_client.py, layout3d.py, pipeline.py
│   │   ├── config.py         # Pydantic Settings loading backend/.env
│   │   ├── db.py             # Neon-ready ConnectionPool, SSL normalization, schema verifier
│   │   ├── schemas.py        # Request/response Pydantic models
│   │   └── main.py           # FastAPI application
│   ├── scripts/init_db.py    # Idempotent migration + schema verification CLI
│   ├── tests/                # pytest suite (unit, DB config, FastAPI health, live Ollama PDF extraction)
│   ├── .env.example
│   ├── pyproject.toml
│   └── requirements.txt
├── docker-compose.yml        # Optional local pgvector/pgvector:pg16 alternative
├── .env.example
└── DEPLOYMENT.md
```

---

## Quick Start (Local Development)

### 1. Prerequisites
- **Node.js** 20+ and **npm**
- **Python** 3.12+
- **Ollama** running locally with:
  ```bash
  ollama pull qwen2.5:3b
  ollama pull nomic-embed-text
  ```
- **Neon PostgreSQL** project (recommended) — or Docker Desktop with `docker compose up -d db`.

### 2. Configure Backend Environment
Copy `backend/.env.example` to `backend/.env` (gitignored) and add your Neon connection strings:

```env
DATABASE_URL=postgresql://<USER>:<PASSWORD>@<ENDPOINT>-pooler.<REGION>.aws.neon.tech/<DB_NAME>?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://<USER>:<PASSWORD>@<ENDPOINT>.<REGION>.aws.neon.tech/<DB_NAME>?sslmode=require
```

Initialize `pgvector`, apply `001_init.sql`, and verify tables/foreign keys/indexes:

```bash
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python scripts/init_db.py
```

### 3. Run Backend & Frontend
```bash
# Terminal 1 — FastAPI backend (http://127.0.0.1:8000)
cd backend
.\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Next.js frontend (http://localhost:3000)
npm install
npm run dev
```

---

## Verification & Testing Status

| Check | Status | Notes |
| --- | --- | --- |
| Frontend `typecheck` / `lint` / `next build` | Passed | 0 errors, 0 warnings (Next.js 16 Turbopack) |
| Frontend Browser QA (`1920`, `1440`, `1024`, `768`, `390`) | Passed | 0 console/hydration/WebGL errors, 0 horizontal overflow |
| Backend unit tests (PDF/DOCX/TXT/MD, chunker, 3D layout, Neon SSL/redaction) | Passed | Real `reportlab` → `pypdf` and `python-docx` tests |
| Live Ollama PDF → `nomic-embed-text` (`768`-dim) → `qwen2.5:3b` extraction | Passed | Extracted 8 entities, 7 relationships, 3D XYZ coordinates |
| Live Neon PostgreSQL E2E persistence / v2.0 Studio / semantic search / deletion cleanup | Passed | Connected to Neon PostgreSQL 17 (`pgvector 0.8.7`); migrations `001`–`003` applied |

Run tests yourself:
```bash
# Frontend
npm run typecheck
npm run lint
npm run build

# Backend
cd backend
.\.venv\Scripts\python -m pytest -v
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for production hosting instructions.

---

## License

Built for curious minds — © 2026 Atlas.
