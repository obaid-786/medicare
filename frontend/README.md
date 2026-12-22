# MediCare AI v3 - Frontend

React 18 + Vite + Tailwind CSS v3. Demo only: not medical advice, use synthetic data.

## Run locally

Requires Node 18+ and the Part 1 backend running on http://localhost:8000.

```bash
cd frontend
cp .env.example .env        # defaults already point at localhost:8000
npm install
npm run dev                 # http://localhost:5173
```

With Docker, from the repo root: `docker compose up` starts Postgres, Redis, the backend and this frontend.

Panels: `/patient`, `/doctor`, `/lab`, `/employee`, `/admin`.

Try it end to end:

1. Open `/patient`, then "View PDF" and "Send to Doctor" on the seeded lab report.
2. Open `/doctor`, click the patient (this writes an audit-log entry), then try the AI Summary and Close Queue.
3. Open `/admin` to see the audit entry, and `/employee` in another tab.
4. In the patient chat type "I want to talk to a human" and watch `/employee`.
5. For video, start the call from the patient chat and from the doctor drawer. Both join the same room.

## Free deployment (Neon -> Render -> Vercel)

Free-tier limits change, so check each provider's current docs.

### 1. Database: Neon (Postgres)

1. Create a project at https://neon.tech and copy the connection string.
2. Keep `sslmode=require` in the URL. The backend accepts `postgres://` and `postgresql://` forms.

### 2. Backend: Render (free web service)

1. Push the repo to GitHub. In Render choose New > Web Service and connect the repo.
2. Settings: Root Directory `backend`, Runtime Python 3, Build Command `pip install -r requirements.txt`,
   Start Command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, Health Check Path `/api/health`, Instance type Free.
   To use the Blueprint instead, copy `backend/render.yaml` to the repo root.
3. Environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `ENCRYPTION_KEY` | long random string (changing it makes old encrypted data unreadable) |
| `CORS_ORIGINS` | your Vercel URL, no trailing slash (set after step 3) |
| `CHROMA_PATH` | `/tmp/chroma` |
| `PYTHON_VERSION` | `3.11.9` |
| `GROQ_API_KEY` | optional, free key from console.groq.com (mock LLM is used if blank) |
| `MEM0_API_KEY` | optional (local memory table is used if blank) |

4. Deploy and note the URL, for example `https://medicare-ai-backend.onrender.com`.

The free service sleeps after about 15 minutes idle and takes about a minute to wake. The UI shows a
"Waking up server" notice and reconnects automatically. A free cron pinger (for example cron-job.org) on
`/api/health` every 10 minutes keeps it warm. PDFs are stored in the database, so they survive restarts.

### 3. Frontend: Vercel

1. Import the repo in Vercel and set Root Directory to `frontend` (framework: Vite).
2. Environment variables:

| Variable | Value |
|---|---|
| `VITE_API_URL` | `https://<your-render-service>.onrender.com` |
| `VITE_WS_URL` | `wss://<your-render-service>.onrender.com` |

3. Deploy. `vercel.json` rewrites every path to `index.html` so routes like `/doctor` work on refresh.
4. Go back to Render and set `CORS_ORIGINS` to the Vercel URL, then redeploy the backend.

### Troubleshooting

- **CORS error in the console:** `CORS_ORIGINS` must exactly match the browser origin (scheme + host, no trailing slash).
- **Chat or employee feed never connects:** use `wss://` (not `ws://`) in `VITE_WS_URL` for https backends.
- **Env var changes have no effect:** Vite reads `VITE_*` at build time, so redeploy the frontend after changing them.
- **Video call stays on "Waiting":** the other person must open the call for the same patient (patient chat and the doctor drawer share one room).