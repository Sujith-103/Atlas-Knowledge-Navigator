# ATLAS Deployment Guide

This guide covers deploying **ATLAS** with a **Next.js** frontend, a **FastAPI** backend, **Neon PostgreSQL (`pgvector`)**, and **Ollama**.

---

## 1. Database — Neon PostgreSQL + `pgvector`

1. Create a project in [Neon Console](https://console.neon.tech/).
2. Copy both connection strings from **Connection Details**:
   - **Pooled URL** (hostname contains `-pooler`) → `DATABASE_URL`
   - **Direct URL** (no `-pooler`) → `DATABASE_URL_UNPOOLED`
3. Ensure `sslmode=require` is present (Atlas also enforces it automatically for `*.neon.tech` hosts).
4. Initialize `pgvector` and apply `backend/app/migrations/001_init.sql` safely:
   ```bash
   cd backend
   python scripts/init_db.py
   ```
   The script runs `CREATE EXTENSION IF NOT EXISTS vector`, creates all 6 tables (`documents`, `document_chunks`, `entities`, `entity_documents`, `entity_chunks`, `relationships`) with `vector(768)` columns, `ON DELETE CASCADE` foreign keys, and HNSW cosine indexes, and prints a secret-free schema verification JSON report.

### Local Alternative (Docker)
If you prefer local PostgreSQL instead of Neon:
```bash
docker compose up -d db
```
Then set `DATABASE_URL=postgresql://atlas:atlas_password@localhost:5432/atlas` in `backend/.env`.

---

## 2. Backend — FastAPI (`backend/`)

Deploy on **Railway**, **Render**, **Fly.io**, or any container/VM host supporting Python 3.12+.

### Required Environment Variables
| Variable | Example | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://...-pooler...neon.tech/...?sslmode=require` | Runtime pooled connection |
| `DATABASE_URL_UNPOOLED` | `postgresql://...neon.tech/...?sslmode=require` | Direct DDL migration connection |
| `OLLAMA_BASE_URL` | `http://localhost:11434` (or private GPU URL) | Ollama API endpoint |
| `OLLAMA_LLM_MODEL` | `qwen2.5:3b` | Structured entity/relationship extraction |
| `OLLAMA_EMBED_MODEL` | `nomic-embed-text` | 768-dim embedding model |
| `EMBEDDING_DIM` | `768` | Must match `vector(768)` schema |
| `CORS_ORIGINS` | `https://your-atlas-domain.vercel.app` | Comma-separated allowed frontend origins |
| `MAX_UPLOAD_MB` | `25` | Max upload size per file |

### Start Command
```bash
uvicorn app.main:app --host 0.0.0.0 --port $PORT
```

### Health Check
Point your platform health probe to `GET /api/health`. It returns:
- `status`: `"ok"` when PostgreSQL + `pgvector` + Ollama LLM + Ollama embedding model are all reachable; `"degraded"` otherwise.
- Errors are sanitized via `sanitize_db_error()` so database credentials are never logged or leaked.

---

## 3. Ollama Model Server

Run Ollama on a machine with sufficient RAM/VRAM and expose it **only on a private network or authenticated tunnel** (do not expose port `11434` unauthenticated to the public internet):

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
```

---

## 4. Frontend — Next.js (Vercel)

1. Import the repository into [Vercel](https://vercel.com/).
2. Set the single public environment variable:
   ```env
   NEXT_PUBLIC_API_URL=https://your-atlas-api.example.com
   ```
   **Security note:** Never add `DATABASE_URL` or any database credential to Vercel frontend env vars or `NEXT_PUBLIC_*` variables.
3. Build command: `npm run build` (Next.js App Router auto-detected).
4. After deployment, update `CORS_ORIGINS` on the FastAPI backend to include your exact production Vercel URL.

---

## 5. End-to-End Post-Deployment Checklist

Once `backend/.env` / production env vars are live:
1. Confirm `GET /api/health` returns `"status": "ok"`.
2. Upload a real PDF via the **Document Ingestion Pipeline** panel in the UI.
3. Confirm chunk count, entity count, and relationship count populate in PostgreSQL.
4. Verify the 3D Knowledge Graph switches automatically from **`DEMO DATASET`** to **`LIVE EXTRACTED KNOWLEDGE`**.
5. Run a query in **Semantic search via pgvector…** and verify returned chunk similarity scores and `Focus node →` links.
6. Delete the test document and verify cascading cleanup removes its chunks, relationships, and orphaned entities.
