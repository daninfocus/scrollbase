# Scrollbase

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

> A self-hosted, open-source tool that turns saved short-form videos into a searchable personal knowledge base.  
> Think Immich but for video content — transcription, OCR, AI categorisation, semantic search.

<!-- screenshot placeholder -->
<!-- ![Scrollbase UI](docs/screenshot.png) -->

---

## Quick start

```bash
git clone https://github.com/daninfocus/scrollbase.git
cd scrollbase
cp .env.example .env          # then add your API keys
docker compose up
```

The API is available at `http://localhost:3000`. Check `GET /health` to confirm it's running.

---

## Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | yes | `postgresql://scrollbase:scrollbase@db:5432/scrollbase` | Postgres connection string |
| `OPENAI_API_KEY` | yes | — | Used for Whisper transcription and embeddings |
| `ANTHROPIC_API_KEY` | yes | — | Used for Claude categorisation and summarisation |
| `DATA_DIR` | no | `/data` | Volume path for downloaded videos and frames |
| `INSTAGRAM_COOKIES` | no | — | Path to a Netscape `cookies.txt` for private content |

---

## API endpoints

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness check — returns `{"status": "ok"}` |
| `POST` | `/ingest` | Queue a video URL for processing; returns `job_id` |
| `GET` | `/reels` | List all reels (paginated with `skip` / `limit`) |
| `GET` | `/reels/{id}` | Get a single reel by UUID |
| `PATCH` | `/reels/{id}` | Update title, summary, or category |
| `DELETE` | `/reels/{id}` | Delete a reel and its media |
| `GET` | `/search?q=` | Keyword + semantic search across all reels |
| `GET` | `/jobs/{id}` | Poll a processing job (`pending → processing → done/failed`) |

### Ingest a video

```bash
curl -X POST http://localhost:3000/ingest \
  -H "Content-Type: application/json" \
  -d '{"url": "https://www.instagram.com/reel/..."}'
```

Response:
```json
{"job_id": "550e8400-e29b-41d4-a716-446655440000"}
```

Poll the job:
```bash
curl http://localhost:3000/jobs/550e8400-e29b-41d4-a716-446655440000
```

---

## Architecture

```
POST /ingest
     │
     ▼
  jobs table (status: pending)
     │
     ▼
  worker.py polls and claims jobs
     │
     ├─ yt-dlp          → downloads MP4 + thumbnail
     ├─ ffmpeg           → extracts frames (1 per 3 s) + WAV audio
     ├─ Tesseract OCR    → reads text from frames
     ├─ OpenAI Whisper   → transcribes audio
     ├─ Claude Haiku     → title, summary, category, tags, language
     └─ OpenAI Embeddings → vector stored in pgvector
```

---

## Contributing

1. Fork the repo and create a feature branch
2. Follow the existing code style (async-first, no blocking calls)
3. Open a pull request — please describe *what* and *why*

---

## Licence

AGPL-3.0 — see [LICENSE](LICENSE) and [LICENCE_NOTICE.md](LICENCE_NOTICE.md).  
Commercial hosting requires a separate licence — contact [email protected].
