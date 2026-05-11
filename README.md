# Scrollbase

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

> A self-hosted, open-source tool that turns saved short-form videos, articles, and social threads into a searchable personal knowledge base.  
> Think Immich but for video content — transcription, OCR, AI categorisation, semantic search, and a RAG Q&A layer on top.

<!-- screenshot placeholder -->
<!-- ![Scrollbase UI](docs/screenshot.png) -->

---

## Features

- **Multi-source ingest** — Instagram reels, YouTube / Shorts, TikTok (via yt-dlp), Twitter/X threads, Reddit, and arbitrary web articles
- **Full processing pipeline** — downloads video, extracts frames, runs OCR, transcribes audio with Whisper, categorises with Claude, embeds with sentence-transformers
- **Semantic search** — pgvector similarity search across all your saved content
- **RAG Q&A** — ask natural-language questions about your library; Claude answers with citations
- **Knowledge pages** — auto-generated wiki-style summaries of topics drawn from your library
- **Web dashboard** — React SPA with Library, Search, Ask, and Knowledge views
- **Telegram bot** — send a URL to the bot; it ingests and replies when done
- **Browser extension** — Chrome extension for saving articles and pages with one click

---

## Quick start

```bash
git clone https://github.com/daninfocus/scrollbase.git
cd scrollbase
cp .env.example .env          # fill in ANTHROPIC_API_KEY at minimum
docker compose up
```

| Service | URL |
|---|---|
| API | `http://localhost:3000` |
| Web dashboard | `http://localhost:8080` |

Check the API is running:

```bash
curl http://localhost:3000/health
# {"status": "ok", "db": "ok"}
```

---

## Environment variables

### Required

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key — used for categorisation, summarisation, and Q&A |

### Database

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql://scrollbase:scrollbase@db:5432/scrollbase` | Postgres connection string |

### Storage

| Variable | Default | Description |
|---|---|---|
| `DATA_DIR` | `/data` | Volume path for downloaded videos, frames, and thumbnails |

### Whisper (transcription)

| Variable | Default | Description |
|---|---|---|
| `WHISPER_MODEL` | `auto` | Model size: `tiny` \| `base` \| `small` \| `medium` \| `large-v3` \| `auto` |
| `WHISPER_DEVICE` | `auto` | `auto` \| `cpu` \| `cuda` — `auto` uses GPU if NVIDIA detected |
| `WHISPER_COMPUTE_TYPE` | `auto` | `auto` \| `int8` \| `float16` \| `float32` |

`auto` selects `large-v3` + `float16` on GPU, `small` + `int8` on CPU.

### Embeddings (semantic search)

| Variable | Default | Description |
|---|---|---|
| `EMBED_MODEL` | `all-MiniLM-L6-v2` | Any [sentence-transformers](https://www.sbert.net) model name |
| `EMBED_DIM` | `384` | Must match the model above (`all-mpnet-base-v2` → `768`) |

### Optional integrations

| Variable | Description |
|---|---|
| `API_KEY` | API key for all requests — blank = auth disabled |
| `INSTAGRAM_COOKIES` | Path to a Netscape `cookies.txt` for private Instagram content |
| `TIKTOK_COOKIES` | Path to a Netscape `cookies.txt` for TikTok (needed for some regions/private content) |
| `TWITTER_COOKIES` | Cookie string from browser DevTools (`auth_token=…; ct0=…`) for Twitter/X |
| `TELEGRAM_BOT_TOKEN` | Telegram bot token — enables the bot service |
| `ALLOWED_USER_IDS` | Comma-separated Telegram user IDs; blank = allow everyone |

---

## API endpoints

### Ingest

| Method | Path | Description |
|---|---|---|
| `POST` | `/ingest` | Queue a single URL for processing |
| `POST` | `/ingest/batch` | Queue multiple URLs at once |
| `POST` | `/ingest/direct` | Accept pre-extracted content (browser extension) |
| `GET` | `/detect?url=` | Preview metadata for a URL before ingesting |

#### Ingest a single URL

```bash
curl -X POST http://localhost:3000/ingest \
  -H "Content-Type: application/json" \
  -d '{"url": "https://www.instagram.com/reel/..."}'
# {"job_id": "550e8400-e29b-41d4-a716-446655440000"}
```

### Jobs

| Method | Path | Description |
|---|---|---|
| `GET` | `/jobs/{id}` | Poll a job — `pending → processing → done / failed` |
| `GET` | `/jobs/stats` | Count of jobs per status |
| `POST` | `/jobs/reset-stuck` | Reset stuck `processing` jobs back to `pending` (use after worker crash) |

### Reels

| Method | Path | Description |
|---|---|---|
| `GET` | `/reels` | List all reels (paginated with `skip` / `limit`; filter with `source_type`) |
| `GET` | `/reels/{id}` | Get a single reel by UUID |
| `PATCH` | `/reels/{id}` | Update title, summary, category, or notes |
| `DELETE` | `/reels/{id}` | Delete a reel and its media |
| `POST` | `/reels/{id}/reprocess` | Clear pipeline outputs and re-queue for processing |
| `GET` | `/reels/{id}/thumbnail` | Serve the reel thumbnail image |

### Search

| Method | Path | Description |
|---|---|---|
| `GET` | `/search?q=` | Keyword + semantic search across all reels |

### Knowledge

| Method | Path | Description |
|---|---|---|
| `POST` | `/knowledge/ask` | Ask a question — RAG answer with citations |
| `GET` | `/knowledge/pages` | List generated topic wiki pages |
| `GET` | `/knowledge/pages/{id}` | Get a single knowledge page |
| `POST` | `/knowledge/pages/generate` | Generate a wiki page for a topic (async, returns `job_id`) |
| `GET` | `/knowledge/pages/generate/{job_id}/status` | Poll page generation status |
| `DELETE` | `/knowledge/pages/{id}` | Delete a knowledge page |

### Misc

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness check — returns `{"status": "ok"}` |

---

## Architecture

```
User submits URL
       │
       ▼
  POST /ingest  ──►  jobs table (status: pending)
                              │
                              ▼
                       worker.py polls jobs
                              │
       ┌────────────┬─────────┴───────────┬────────────┬────────────┐
       │            │                     │            │            │
  Instagram    YouTube/Shorts          Twitter/X    Reddit      Article
  (yt-dlp)    (yt-dlp/captions)     (GraphQL API)  (JSON API)  (trafilatura)
       │            │                     │            │            │
       └────────────┴─────────┬───────────┴────────────┘            │
                              │                                      │
                    ┌─────────▼──────────┐                          │
                    │  ffmpeg             │◄─────────────────────────┘
                    │  - extract frames   │
                    │  - extract WAV      │
                    └─────────┬──────────┘
                              │
               ┌──────────────┼──────────────┐
               │              │              │
          EasyOCR         Whisper       ── skip for articles ──
          (frames)        (audio)
               │              │
               └──────┬───────┘
                      │
                 Claude Haiku
              (title, summary, category,
               tags, entities, recipe)
                      │
              sentence-transformers
              (384-dim embedding)
                      │
               pgvector store
                      │
               status → done
```

### Services

| Service | Port | Description |
|---|---|---|
| `api` | 3000 | FastAPI — HTTP endpoints + background job queue |
| `worker` | — | Polls and runs the processing pipeline (up to 3 concurrent) |
| `web` | 8080 | React SPA served via Nginx |
| `bot` | — | Telegram bot — ingests URLs sent via chat |
| `db` | 5432 | PostgreSQL 16 + pgvector |

### Storage volumes

| Volume | Description |
|---|---|
| `scrollbase_data` | Downloaded videos, thumbnails, extracted frames |
| `scrollbase_db` | Postgres data directory |
| `scrollbase_models` | Whisper and embedding model cache (persisted across restarts) |

---

## Browser extension

The Chrome extension (`/extension`) lets you save the current page without leaving the browser.

1. Open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `extension/` folder
2. Click the Scrollbase icon and set your API URL (`http://localhost:3000`)
3. Visit any article, tweet, or Reddit thread and click **Save**

---

## Telegram bot

Set `TELEGRAM_BOT_TOKEN` in `.env`, then:

```bash
docker compose up bot
```

Send any supported URL to the bot — it replies with the job ID and notifies you when processing is complete. Set `ALLOWED_USER_IDS` to restrict access to specific Telegram accounts.

---

## GPU acceleration

Whisper runs on CPU by default. To enable NVIDIA GPU acceleration, uncomment the `deploy` block in `docker-compose.yml` for both `api` and `worker`:

```yaml
deploy:
  resources:
    reservations:
      devices:
        - driver: nvidia
          count: all
          capabilities: [gpu]
```

The NVIDIA Container Toolkit must be installed on the host. `WHISPER_MODEL` will automatically select `large-v3` on GPU.

---

## Contributing

1. Fork the repo and create a feature branch
2. Follow the existing code style (async-first, no blocking calls in async functions)
3. Run the test suite: `cd api && pip install -r requirements-dev.txt && python -m pytest tests/ -v`
4. Open a pull request — describe *what* and *why*

---

## Licence

AGPL-3.0 — see [LICENSE](LICENSE) and [LICENCE_NOTICE.md](LICENCE_NOTICE.md).  
Commercial hosting requires a separate licence — contact [email protected].
