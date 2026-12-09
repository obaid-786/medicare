# MediCare AI v3

A demo-grade, multi-tenant-ready medical platform with five role-based panels, a 7-agent LangGraph chatbot, and WebRTC video calls.

> **Demo only. Not medical advice. Use synthetic data.** Do not store real patient information in this project.

## Features

- **Patient panel:** registration, vitals charts (Recharts), lab reports, prescription PDF download, floating AI chat with video call
- **Doctor panel:** live patient queue, audit-logged record access, lab PDF viewer, AI summary, video call, close queue
- **Lab worker panel:** PDF upload with validation and progress
- **Employee panel:** live chatbot handoff requests with full transcripts
- **Admin panel:** searchable, sortable audit log with CSV export
- **Multi-agent chatbot (LangGraph):** Router, Diagnostic, Safety Critic, Recommendation (ChromaDB RAG), Lab, Doctor Assistant, Handoff
- **Long-term memory** of chronic conditions (Mem0, with a local fallback)
- **Zero paid keys needed:** every external service has a built-in mock or fallback

## Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS 3, React Router, Recharts, Lucide, WebRTC |
| Backend | FastAPI, SQLAlchemy 2, LangGraph, LangChain, Groq (`llama-3.3-70b-versatile`), ChromaDB, ReportLab |
| Data | PostgreSQL (SQLite fallback), Redis (in-memory fallback), encrypted diagnosis history |

## Project structure

```
medicare-ai-v3/
├── docker-compose.yml
├── .env.example
├── backend/     # FastAPI app, agents, services, routers, Dockerfile, render.yaml
└── frontend/    # React app (see frontend/README.md for deployment details)
```

## Quick start

**Docker (everything at once):**

```bash
cp .env.example .env
docker compose up
```

- App: http://localhost:5173
- API docs: http://localhost:8000/docs

**Without Docker:**

```bash
# Backend (uses SQLite + mock LLM when no env vars are set)
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload

# Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Configuration

| Variable | Purpose | If blank |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection | SQLite file |
| `REDIS_URL` | Employee broadcast pub/sub | In-memory hub |
| `GROQ_API_KEY` | Real LLM | Deterministic mock LLM |
| `MEM0_API_KEY` | Mem0 cloud memory | Local database table |
| `ENCRYPTION_KEY` | Encrypts diagnosis history | Insecure dev key (change it) |
| `CORS_ORIGINS` | Allowed frontend origins | `*` |
| `VITE_API_URL` / `VITE_WS_URL` | Backend URLs for the frontend | `localhost:8000` |

## Demo data

Seeded on first start: 1 clinic, 3 doctors (`d-demo-1` to `d-demo-3`), 2 patients (`p-demo-1`, `p-demo-2`), 14 days of vitals each, and one lab report. The lab worker ID is `lw-demo-1`.

## Try it

1. `/patient`: view the lab report PDF, then click **Send to Doctor**
2. `/doctor`: open the patient (writes an audit entry), then try **AI Summary**
3. `/admin`: see the audit log and export it
4. In the patient chat, type "I want to talk to a human" and watch `/employee`
5. Start a video call from the patient chat and from the doctor drawer

## Free deployment

Neon (Postgres) → Render (backend) → Vercel (frontend). Step-by-step instructions are in [`frontend/README.md`](frontend/README.md). Free Render services sleep after about 15 minutes idle, and the UI reconnects automatically.

## Auth and SaaS roadmap

There is **no authentication** in this demo. All access goes through one function, `get_request_context()`, and every table has a `clinic_id`. To go multi-tenant, replace that function with real login (JWT or a provider), add roles, and then add billing and compliance.

## License

MIT (or your choice). For learning and demonstration only.
