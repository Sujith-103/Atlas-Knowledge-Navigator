# ATLAS — AI Knowledge Graph Navigator

> **Navigate the universe of knowledge.**
> Turn scattered PDFs, DOCX files, Markdown notes, and ZIP archives into a living, queryable 3D knowledge graph backed by local **Ollama** inference and **Neon PostgreSQL + `pgvector`**.

![Next.js 16](https://img.shields.io/badge/Next.js-16.5-050711?style=flat-square&logo=next.js&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-R3F-8B5CF6?style=flat-square&logo=three.js&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-22D3EE?style=flat-square&logo=fastapi&logoColor=white)
![pgvector](https://img.shields.io/badge/PostgreSQL%2017-pgvector%200.8.7-3B82F6?style=flat-square&logo=postgresql&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-qwen2.5%3A3b%20%2B%20nomic--embed--text-101629?style=flat-square)
![Tests](https://img.shields.io/badge/pytest-22%2F22%20passing-10B981?style=flat-square)

---

## Screenshots

### Cinematic Landing Experience (Desktop)
![ATLAS Desktop Hero — interactive 3D neural network and glass navigation](docs/screenshots/hero-desktop.png)

### Live 3D Neural Galaxy & Node Line Graph
*Extracted directly from an uploaded PDF (`39` entities, `31` relationships, `10` domain clusters) with a Hybrid **Neural Galaxy + Molecular Network + Constellation Clusters** layout.*
![Live 3D Neural Galaxy with domain clusters and Node Line Graph inspector](docs/screenshots/landing-galaxy.png)

### ATLAS v2.0 Studio — AI Graph Explorer
*Live Neon PostgreSQL graph (`114` nodes, `81` edges) focusing a cross-document link between `PostgreSQL` and `pgvector` with grounded source citations.*
![ATLAS v2.0 Studio showing live 3D graph and grounded Explorer citations](docs/screenshots/studio-explorer.png)

### Responsive Mobile Experience (`390×844`)
<p align="center">
  <img src="docs/screenshots/mobile-hero.png" alt="ATLAS mobile hero at 390x844 with zero horizontal overflow" width="290" />
</p>

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Frontend — Next.js 16 (App Router + Turbopack)"]
        LP["Landing Experience (/)<br/>Three.js Neural Universe + GSAP + Lenis"]
        ST["v2.0 Studio (/studio)<br/>Filters • Explorer • Clusters • Provenance • Gaps • Sources"]
        KG3D["KnowledgeGraph3D.tsx<br/>Hybrid Neural Galaxy + OrbitControls + Raycasting"]
        KG2D["KnowledgeGraph.tsx<br/>Preserved 2D Cytoscape.js View"]
    end

    subgraph API["Backend — FastAPI (Python 3.12)"]
        MW["GZipMiddleware • Explicit CORS<br/>Optional API_KEY • X-Atlas-Workspace"]
        V1["v1 API (/api/*)<br/>Health • Upload • Documents • Graph • Search"]
        V2["v2 API (/api/v2/*)<br/>Filters • Resolution • Clusters • Paths • Gaps • Explorer"]
        PIPE["Ingestion Pipeline<br/>Parser → Chunker → Embedder → LLM Extractor → 3D Layout"]
    end

    subgraph AI["Local AI Runtime (Ollama)"]
        LLM["qwen2.5:3b<br/>JSON-Schema Entity & Relationship Extraction"]
        EMB["nomic-embed-text<br/>768-dim Dense Embeddings"]
    end

    subgraph DB["Neon PostgreSQL 17 + pgvector 0.8.7"]
        PG[("8 Tables • vector(768) HNSW Cosine Indexes<br/>Per-Workspace Isolation • TLS + Pooled Connections")]
    end

    LP & ST --> KG3D & KG2D
    LP & ST -- "REST + XHR Upload Progress (gzip)" --> MW
    MW --> V1 & V2
    V1 --> PIPE
    PIPE --> LLM & EMB
    V2 -. "Semantic Queries" .-> EMB
    PIPE & V1 & V2 -- "SQL / pgvector (<=>)" --> PG
```

---

## Ingestion & Knowledge Graph Pipeline

```mermaid
flowchart TD
    A["Upload PDF / DOCX / TXT / MD / ZIP"] --> B["Validate Extension, Size, Filename<br/>& ZIP Bomb / Path-Traversal Guards"]
    B --> C["In-Memory Text Extraction<br/>(pypdf • python-docx • UTF-8/Latin-1)"]
    C --> D["Sentence-Aware Overlapping Chunking<br/>(900 chars, 150 overlap)"]
    D --> E["Batched Vector Embeddings<br/>nomic-embed-text (batch 16, 768-dim)"]
    D --> F["Resilient Schema-Locked Extraction<br/>qwen2.5:3b (sampled chunks, skip-on-error)"]
    E --> G["Persist document_chunks + HNSW Index"]
    F --> H["Deduplicate Within Workspace<br/>(workspace_id, normalized_name)"]
    H --> I["Persist entities, entity_documents,<br/>entity_chunks & relationships"]
    I --> J["Deterministic 3D Force-Directed Layout<br/>(XYZ Coordinates per Workspace)"]
    J --> K["Hybrid 3D Galaxy Renderer<br/>Hub • Primary • Secondary • Tertiary Tiers"]
```

---

## Database Schema (ER Diagram)

Migrations (`001_init.sql` → `002_v2_features.sql` → `003_security_workspace_constraints.sql`) are applied idempotently and preserve `vector(768)` HNSW cosine indexes.

```mermaid
erDiagram
    documents ||--o{ document_chunks : "contains"
    documents ||--o{ entity_documents : "mentions"
    documents ||--o{ relationships : "supports"
    document_chunks ||--o{ entity_chunks : "links"
    entities ||--o{ entity_documents : "appears_in"
    entities ||--o{ entity_chunks : "extracted_from"
    entities ||--o{ relationships : "source / target"
    entities ||--o{ entity_merges : "canonical_entity"

    documents {
        uuid id PK
        text workspace_id
        text filename
        text collection
        text_array tags
        int version
        text content_hash
        text status
        int chunk_count
        int entity_count
        int relationship_count
    }

    document_chunks {
        uuid id PK
        uuid document_id FK
        int chunk_index
        text content
        vector_768 embedding
    }

    entities {
        text id PK
        text workspace_id
        text normalized_name
        text label
        text category
        text cluster
        real confidence
        real pos_x
        real pos_y
        real pos_z
        text_array aliases
        text_array original_labels
        vector_768 embedding
    }

    relationships {
        text id PK
        text workspace_id
        text source_id FK
        text target_id FK
        text relation
        text description
        text evidence
        real weight
        real confidence
        uuid document_id FK
        timestamptz created_at
    }

    collections {
        uuid id PK
        text workspace_id
        text name
        text description
        text color
    }

    entity_merges {
        uuid id PK
        text workspace_id
        text canonical_entity_id FK
        text merged_entity_id
        text merged_label
        jsonb original_snapshot
        real similarity
    }
```

---

## Key Capabilities

### Frontend & 3D Visualization (`/`, `/studio`)
- **Cinematic 3D Neural Universe**: Multi-shell procedural neural network (`NeuralNetwork.tsx`) with custom GLSL shaders, traveling synaptic pulses, mouse parallax, tiered particle budgets (`useMediaProfile.ts`), `IntersectionObserver` + `visibilitychange` pausing, and `prefers-reduced-motion` support.
- **Hybrid 3D Knowledge Graph (`KnowledgeGraph3D.tsx`)**: Combines **Neural Galaxy** (logarithmic spiral dust disk), **Molecular Network** (orbiting electron rings on primary/hub nodes), and **Constellation Clusters** (domain nebula clouds), with native WebGL `THREE.Sprite` labels, clickable edge midpoints for provenance, animated GLSL info-flow particles, and a docked `NodeLineGraph` inspector.
- **Preserved 2D Cytoscape View (`KnowledgeGraph.tsx`)**: Seamless `3D Universe` ↔ `2D Cytoscape` switcher with `Constellation`, `Force`, and `Orbit` layouts.
- **Custom Cursor & Motion**: Interpolated cursor ring with contextual labels, magnetic buttons, Lenis smooth scrolling synced with GSAP `ScrollTrigger`, and `360ms` first-visit loader skipped on repeat session loads.

### ATLAS v2.0 Knowledge Discovery (`/studio`)
- **AI Graph Explorer**: Natural-language query routing for cross-document concepts, document lookup, neighborhood traversal, BFS shortest paths, and `pgvector` semantic search with grounded citations.
- **Intelligent Entity Resolution**: Duplicate detection combining normalized names, acronyms, token Jaccard, and **in-database `pgvector` cosine similarity** — never auto-merges blindly; supports manual transactional merge and snapshot-based separation.
- **Advanced Clustering**: Domain clusters + deterministic label-propagation community clusters, cross-cluster bridge inspection, cluster isolation, and collapse/expand controls.
- **Relationship Provenance Inspector**: Displays source, target, relation, description, confidence, weight, supporting document/collection/version, verbatim supporting quote (honestly flagged when empty), and extraction timestamp.
- **Experimental Knowledge Gap Analysis**: Explicitly separates **Verified Observations** (isolated nodes, weakly connected clusters, low-evidence concepts) from **Algorithmic Suggestions** (high-similarity missing links computed via SQL `pgvector`).
- **Source Management & Filtering**: Collections CRUD, tags, document versioning (`vN`), reprocessing, safe deletion (preserving entities/edges still supported by other documents), and multi-facet filtering (`node_types`, `relation_types`, `document_ids`, `collection`, `min_confidence`).

---

## Project Structure

```text
Atlas/
├── docs/screenshots/          # Verified desktop, 3D galaxy, Studio & mobile captures
├── src/
│   ├── app/
│   │   ├── page.tsx           # Cinematic landing experience (/)
│   │   ├── studio/page.tsx    # Dedicated ATLAS v2.0 Studio (/studio)
│   │   └── globals.css        # Design tokens, glass surfaces, content-visibility
│   ├── components/
│   │   ├── 3d/                # NeuralNetwork, FloatingParticles, NeuralCanvas, GlobalHeroBackground
│   │   ├── graph/             # KnowledgeGraph3D, KnowledgeGraph (2D), NodeLineGraph, DocumentUploadPanel
│   │   ├── studio/            # StudioClient, ExplorerPanel, ClusterPanel, RelationshipInspector,
│   │   │                      # GapAnalysisPanel, CollectionsAndEntitiesPanel
│   │   ├── layout/            # Navbar, Footer
│   │   ├── providers/         # SmoothScrollProvider (Lenis + GSAP)
│   │   ├── sections/          # Hero, Features, GraphShowcase, Technology, FinalCTA
│   │   └── ui/                # CustomCursor, MagneticButton, GlassCard, LoadingScreen, AtlasLogo
│   ├── hooks/                 # useMediaProfile, useMousePosition, useReducedMotion
│   └── lib/                   # api.ts, graph-types.ts, galaxy-layout.ts, graph-data.ts, animations.ts
├── backend/
│   ├── app/
│   │   ├── migrations/        # 001_init.sql, 002_v2_features.sql, 003_security_workspace_constraints.sql
│   │   ├── services/          # parser.py, chunker.py, ollama_client.py, layout3d.py,
│   │   │                      # pipeline.py, graph_analytics.py, v2_routes.py
│   │   ├── config.py          # Pydantic Settings loading backend/.env
│   │   ├── db.py              # Neon ConnectionPool (max_size=16), TLS normalization, redaction
│   │   ├── schemas.py         # Pydantic API models
│   │   └── main.py            # FastAPI v2.0 entrypoint (GZip, CORS, v1 + v2 routers)
│   ├── scripts/init_db.py     # Idempotent migration + schema verification CLI
│   ├── tests/                 # 22 pytest unit, security, Ollama & isolated Neon tests
│   ├── .env.example
│   ├── pyproject.toml
│   └── requirements.txt
├── docker-compose.yml         # Optional local pgvector/pgvector:pg16 alternative
├── .env.example
└── DEPLOYMENT.md
```

---

## Quick Start & Setup

### 1. Prerequisites
- **Node.js** 20+ and **npm**
- **Python** 3.12+
- **Ollama** running locally with both models pulled:
  ```bash
  ollama pull qwen2.5:3b
  ollama pull nomic-embed-text
  ```
- **Neon PostgreSQL** (recommended) or Docker Desktop (`docker compose up -d db`).

### 2. Configure Environment Variables

Copy `backend/.env.example` → `backend/.env` (gitignored):

```env
DATABASE_URL=postgresql://<USER>:<PASSWORD>@<EP>-pooler.<REGION>.aws.neon.tech/<DB>?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://<USER>:<PASSWORD>@<EP>.<REGION>.aws.neon.tech/<DB>?sslmode=require
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_LLM_MODEL=qwen2.5:3b
OLLAMA_EMBED_MODEL=nomic-embed-text
EMBEDDING_DIM=768
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
# Optional shared secret protecting all /api/* and /api/v2/* data endpoints
API_KEY=
```

Copy `.env.example` → `.env.local` if pointing the frontend at a non-local backend:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

> **Security note:** Never place `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, or secret API keys in `.env.local` or any `NEXT_PUBLIC_*` variable.

### 3. Install Dependencies & Apply Migrations

```bash
# Backend
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
.\.venv\Scripts\python scripts/init_db.py

# Frontend (from repository root)
cd ..
npm install
```

### 4. Run Backend & Frontend

```bash
# Terminal 1 — FastAPI API (http://127.0.0.1:8000)
cd backend
.\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# Terminal 2 — Next.js App (http://localhost:3000)
npm run dev
```

For production frontend mode:
```bash
npm run build
npm run start -- -p 3000
```

---

## API Reference

### Headers
| Header | Required | Description |
| --- | --- | --- |
| `X-Atlas-Workspace` | Optional | Workspace slug (`^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$`, defaults to `default`) |
| `X-API-Key` or `Authorization: Bearer <key>` | When `API_KEY` env is set | Protects all `/api/*` and `/api/v2/*` data endpoints (`/api/health` remains public) |

### v1 Core Endpoints (`/api/*`)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Live PostgreSQL/`pgvector` & Ollama model availability probe (public) |
| `POST` | `/api/documents/upload` | Multipart upload (`.pdf`, `.docx`, `.txt`, `.md`, `.zip`) with optional `collection`, `tags` |
| `GET` | `/api/documents` | List workspace documents and ingestion status |
| `GET` | `/api/documents/{doc_id}` | Inspect single document (UUID-validated) |
| `POST` | `/api/documents/{doc_id}/extract-graph` | Re-run LLM extraction over stored chunks |
| `DELETE` | `/api/documents/{doc_id}` | Delete document & clean up orphaned entities |
| `GET` | `/api/graph` | Live extracted entities (with XYZ positions) & relationships |
| `POST` | `/api/search` | `pgvector` cosine similarity search across document chunks |

### v2 Discovery Endpoints (`/api/v2/*`)
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v2/graph` | Filtered graph (`node_types`, `relation_types`, `document_ids`, `collection`, `cluster`, `min_confidence`) + facets |
| `GET` | `/api/v2/relationships/{rel_id}` | Verified relationship provenance (source, target, confidence, doc, quote, timestamp) |
| `GET` | `/api/v2/entities/duplicates` | Duplicate entity candidates (lexical + SQL `pgvector` cosine similarity) |
| `GET` | `/api/v2/entities/merges` | Reversible entity merge audit log |
| `POST` | `/api/v2/entities/merge` | Manual transactional merge storing reversible JSONB snapshot |
| `POST` | `/api/v2/entities/separate/{merge_id}` | Restore previously merged entity from snapshot |
| `GET` | `/api/v2/clusters` | Domain & label-propagation community clusters + cross-cluster bridges |
| `GET` | `/api/v2/path?source=&target=` | Undirected BFS shortest path between two entities |
| `GET` | `/api/v2/gaps` | Verified structural gaps + SQL `pgvector` algorithmic link suggestions |
| `POST` | `/api/v2/explorer/query` | Natural-language graph explorer with grounded citations |
| `GET` / `POST` / `DELETE` | `/api/v2/collections` | Per-workspace collection management |
| `GET` | `/api/v2/documents` | Workspace documents with `collection`, `tags`, `version`, `content_hash` |
| `PATCH` | `/api/v2/documents/{doc_id}/metadata` | Update document collection and/or tags |
| `POST` | `/api/v2/documents/{doc_id}/reprocess` | Increment version & re-extract graph from chunks |
| `DELETE` | `/api/v2/documents/{doc_id}` | Safe delete preserving shared entities & other documents' edges |

### Example Requests

```bash
# Check backend, Neon pgvector & Ollama status
curl http://127.0.0.1:8000/api/health

# Upload a PDF or ZIP archive into a scoped workspace & collection
curl -X POST http://127.0.0.1:8000/api/documents/upload \
  -H "X-Atlas-Workspace: research" \
  -F "files=@paper.pdf" \
  -F "collection=AI Systems" \
  -F "tags=rag,pgvector"

# Ask the AI Graph Explorer a grounded cross-document question
curl -X POST http://127.0.0.1:8000/api/v2/explorer/query \
  -H "Content-Type: application/json" \
  -H "X-Atlas-Workspace: research" \
  -d '{"query":"Find concepts shared across multiple documents."}'
```

---

## Project Demonstration Flow

1. **Open `/`** → Explore the live 3D neural universe, scroll to **Interactive Experience**, and check the live `PostgreSQL + pgvector` and `Ollama` health badges.
2. **Ingest Real Documents** → Drop PDF, DOCX, TXT, Markdown, or ZIP files into **Document Ingestion Pipeline**. Watch upload progress, chunking, embedding (`nomic-embed-text`), and entity extraction (`qwen2.5:3b`) switch the 3D graph automatically to **`LIVE EXTRACTED KNOWLEDGE`**.
3. **Open `/studio`** → Switch between `3D` Neural Galaxy and `2D` Cytoscape views, filter by entity category / relation / document / collection / confidence, and click **`Expand Neighbors`**.
4. **Trace Connections (`Explorer` tab)** → Run *"Find concepts shared across multiple documents."*, or pick any two entities in **Shortest Path Finder** to highlight the exact multi-hop chain.
5. **Inspect Provenance (`Provenance` tab)** → Click any 3D edge midpoint or edge list row to see confidence, weight, source document version, verbatim quote (when extracted), and timestamp.
6. **Audit Knowledge Health (`Gaps` & `Sources` tabs)** → Inspect verified isolated nodes and weak clusters alongside experimental `pgvector` missing-link suggestions, manage collections/tags/versions, and manually merge or undo duplicate entity candidates.

---

## Verification, Performance & Security

### Verified Quality Suite
| Check | Result |
| --- | --- |
| Backend `pytest` | **22/22 passed** (`52.35s`) — unit, real PDF/DOCX/ZIP, live Ollama extraction, isolated Neon merge/separate/safe-delete, auth/UUID/filename/zip-bomb tests |
| Ruff (`0.17.8`, `F,B,S` ignoring `B008,S101,S608`) | **0 errors** (`All checks passed!`) |
| Frontend `tsc --noEmit` | **0 errors** |
| Frontend `eslint` | **0 errors, 0 warnings** |
| Production `next build` (Turbopack) | **Passed** (`7.4s`; prerendered `/`, `/_not-found`, `/studio`) |
| Browser QA (`1920`, `1440`, `1024`, `768`, `390`px) | **PASS** — `0` console errors, `0` HTTP `>= 400` responses, `0` horizontal overflow |

### Measured API Performance (Neon `aws-ap-southeast-1`)
- **`GZipMiddleware`**: `GET /api/v2/graph` compresses **`90,512 B → 12,503 B`** (**86.2% smaller**); `GET /api/v2/clusters` **`21,100 B → 3,532 B`** (**83.3% smaller**).
- **`pgvector` SQL Pushdown**: Moved entity-pair cosine similarity inside PostgreSQL (`<=>`), eliminating transferring `768`-dim float vectors over the wire:
  - `GET /api/v2/gaps`: **`2,278ms → 1,102–1,297ms`** (**~48% faster**)
  - `GET /api/v2/entities/duplicates`: **`1,849ms → 1,098–1,221ms`** (**~41% faster**)
- **7-Way Concurrent `/studio` Burst**: Pool `max_size=16` + 45s `_require_db()` readiness cache → **`7/7 HTTP 200` in `3.66s` wall time**, `0` timeouts (`GET /api/v2/graph` **`587ms`**, Provenance **`>15s → 1.59s`**).

### Security Controls
- Optional `API_KEY` authentication (`X-API-Key` / `Authorization: Bearer`) across all v1 & v2 data endpoints (`/api/health` remains public).
- Strict per-workspace isolation (`X-Atlas-Workspace` regex validation, `UNIQUE (workspace_id, normalized_name)`, workspace-scoped 3D layout updates).
- UUID path validation (`HTTP 400` instead of `500`), filename sanitization, ZIP path-traversal / member-size / compression-ratio (`100:1`) bomb guards.
- Explicit CORS methods/headers (strips `"*"` origins with credentials), parameterized SQL queries, and `sanitize_db_error()` credential redaction.
- Secret scan: **`0`** credentials in `src/`, `.next/static/`, and staged git diffs.

---

## Known Limitations

- **Cold Ollama embedding latency**: First `POST /api/search` after model idle takes `~9.3s` while Ollama loads `nomic-embed-text` (`~1.87s` warm).
- **Pre-v2 extracted edges**: Relationships ingested before `002_v2_features.sql` may have blank `description`/`evidence` fields (honestly displayed as absent rather than fabricated).
- **Legacy Ruff style hints**: Non-functional style rules (`SIM117`, `BLE001`, `I001`, `UP035`) remain unrefactored to keep release churn minimal.
- **2D Cytoscape in `/studio`**: Preserved as an interactive prototype view; live PostgreSQL filtering, cluster isolation, and provenance picking run in the 3D Galaxy view.
- **Remote database RTT**: Baseline Neon `aws-ap-southeast-1` round-trip latency is `~600–800ms` per uncached call.

---

## License

Built for curious minds — © 2026 Atlas. See [DEPLOYMENT.md](DEPLOYMENT.md) for production hosting instructions.
