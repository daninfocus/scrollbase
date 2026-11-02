# Scrollbase

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](https://www.gnu.org/licenses/agpl-3.0)

> A self-hosted, open-source tool that turns saved videos, articles, and social threads into a searchable personal knowledge base.  
> Clip anything from your browser, transcribe it with Whisper, categorise it with Claude, and ask questions about your entire library.

---

## Features

- **Multi-source ingest** — Instagram reels, YouTube / Shorts, TikTok, Twitter/X threads, Reddit, articles, products, music, books, and more
- **Browser extension** — clip any page with one click; record tab audio for live video with Whisper transcription
- **Full pipeline** — yt-dlp download → frame extraction → EasyOCR → Whisper → Claude Haiku categorisation → pgvector embedding
- **Semantic search** — similarity search across everything you've saved
- **RAG Q&A** — ask natural-language questions; Claude answers with citations from your library
- **Knowledge pages** — auto-generated wiki summaries of topics drawn from your library
- **Web dashboard** — Library, Search, Ask, and Knowledge views
- **Telegram bot** — send a URL to the bot; it processes and replies when done

---

## Quick start

### Prerequisites

- Docker and Docker Compose v2
- An [Anthropic API key](https://console.anthropic.com) (Claude — required)

```bash
git clone https://github.com/daninfocus/scrollbase.git
cd scrollbase
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY
docker compose up -d
```

| Service | URL |
|---|---|
| Web dashboard | `http://localhost:8080` |
| API | `http://localhost:3000` |

Verify the API is up:

```bash
curl http://localhost:3000/health
# {"status":"ok","db":"ok"}
```

> **First boot:** the worker downloads Whisper and embedding models on startup (~1–2 GB depending on model). The first video job will be slow — subsequent ones are fast. Check progress with `docker compose logs -f worker`.

---

## Environment variables

Copy `.env.example` to `.env` and edit it. All variables except `ANTHROPIC_API_KEY` have sensible defaults.

### Required

| Variable | Description |
|---|---|
| `ANTHROPIC_API_KEY` | Claude API key — used for categorisation, summarisation, and Q&A |

### Auth

| Variable | Default | Description |
|---|---|---|
| `API_KEY` | _(blank)_ | Protects all API endpoints with an `X-API-Key` header. Blank = auth disabled. Set this if your instance is reachable from the internet. |

### Database

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | `postgresql://scrollbase:scrollbase@db:5432/scrollbase` | Postgres connection string |

### Storage

| Variable | Default | Description |
|---|---|---|
| `DATA_DIR` | `/data` | Container path for downloaded videos, frames, and thumbnails |

### Whisper (transcription)

| Variable | Default | Description |
|---|---|---|
| `WHISPER_MODEL` | `auto` | `tiny` \| `base` \| `small` \| `medium` \| `large-v3` \| `auto` |
| `WHISPER_DEVICE` | `auto` | `auto` \| `cpu` \| `cuda` |
| `WHISPER_COMPUTE_TYPE` | `auto` | `auto` \| `int8` \| `float16` \| `float32` |

`auto` picks `large-v3` + `float16` on GPU, `small` + `int8` on CPU.

**Recommended model by hardware:**

| Hardware | Model | Notes |
|---|---|---|
| CPU only | `small` | Fast enough, good quality |
| 4 GB VRAM | `medium` | Good balance |
| 8+ GB VRAM | `large-v3` | Best quality (default on GPU) |

### Embeddings (semantic search)

| Variable | Default | Description |
|---|---|---|
| `EMBED_MODEL` | `all-MiniLM-L6-v2` | Any [sentence-transformers](https://www.sbert.net) model |
| `EMBED_DIM` | `384` | Must match the model — `all-mpnet-base-v2` uses `768` |

> **Warning:** changing `EMBED_MODEL` after you have data requires re-embedding everything. Use `POST /reels/{id}/reprocess` or drop and recreate the `reel_embeddings` table.

### Cookies (optional)

Cookies let Scrollbase download content that requires a logged-in account (private Instagram, age-gated TikTok, Twitter/X media, etc).

#### Instagram / TikTok

1. Install a browser extension that exports Netscape-format `cookies.txt` (e.g. "Get cookies.txt LOCALLY").
2. Log in to Instagram or TikTok in your browser, then export cookies to a file.
3. Place the file next to `docker-compose.yml`, e.g. `cookies/instagram.txt`.
4. Mount it in `docker-compose.yml` under the `api` and `worker` services:
   ```yaml
   volumes:
     - ./cookies/instagram.txt:/cookies/instagram.txt
   ```
5. Set the path in `.env`:
   ```
   INSTAGRAM_COOKIES=/cookies/instagram.txt
   TIKTOK_COOKIES=/cookies/tiktok.txt
   ```

#### Twitter / X

No file needed — paste your browser cookie string directly into `.env`:

1. Open Twitter/X in Chrome and log in.
2. Open DevTools → **Application** → **Cookies** → `https://twitter.com`.
3. Copy the values of `auth_token` and `ct0`.
4. Set in `.env`:
   ```
   TWITTER_COOKIES=auth_token=abc123; ct0=xyz789
   ```

### CORS

| Variable | Default | Description |
|---|---|---|
| `ALLOWED_ORIGINS` | `*` | Comma-separated allowed origins, or `*` for all. Set to your domain when exposing publicly. |

### Telegram bot

| Variable | Description |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Bot token from [@BotFather](https://t.me/BotFather) — leave blank to disable the bot |
| `ALLOWED_USER_IDS` | Comma-separated Telegram user IDs allowed to use the bot. Blank = no restriction. |

---

## Browser extension

The Chrome extension (`/extension`) saves any page to Scrollbase without leaving the browser. For video pages it can also **record tab audio** and send it for Whisper transcription.

### Install (developer mode)

1. In Chrome, go to `chrome://extensions` and enable **Developer mode** (top-right toggle).
2. Click **Load unpacked** and select the `extension/` folder from this repo.
3. Click the Scrollbase icon in the toolbar (pin it for easy access).

### Configure the extension

Click the extension icon → **⚙ settings**:

| Setting | What to enter |
|---|---|
| **Scrollbase URL** | The URL of your Scrollbase instance. If running locally: `http://localhost:8080`. If accessed via a domain: `https://scrollbase.example.com`. **Use port 8080 (nginx), not 3000 (API directly).** |
| **API Key** | The value of `API_KEY` from your `.env`. Leave blank if auth is disabled. |

### Supported pages

| Page type | What gets saved |
|---|---|
| Articles / blog posts | Title, body text, author |
| Twitter/X threads | Full thread text, like count |
| Reddit posts | Post body + top comments |
| YouTube videos | Description + captured captions |
| Instagram reels | Caption, author handle |
| TikTok videos | Caption, author handle |
| Substack / Medium / Ghost | Full article text |
| Amazon products | Title, price, description |
| Spotify tracks/albums | Title, artist |
| Goodreads books | Title, author, description |
| IMDB titles | Title, year, synopsis |
| Steam games | Title, description |
| SoundCloud tracks | Title, artist |

### Video pages — audio recording

When you open a video page (Instagram, TikTok, YouTube), the extension offers two options:

- **Record while watching** — click Record, switch to the tab, watch the video, then come back and click Done. The audio is sent to your Scrollbase instance for Whisper transcription. Maximum recording time is 5 minutes.
- **Save text only** — saves the caption/description without audio. No transcription is attempted.

---

## Telegram bot

```bash
# Set TELEGRAM_BOT_TOKEN in .env first, then:
docker compose up -d bot
```

Send any supported URL to the bot. It will:
1. Acknowledge the URL and start processing.
2. Notify you when the job is done (or failed).

Use `ALLOWED_USER_IDS` to restrict the bot to specific accounts. Find your Telegram user ID by messaging [@userinfobot](https://t.me/userinfobot).

---

## Exposing Scrollbase to the internet

Running behind a reverse proxy (Caddy, nginx, Traefik) is the recommended approach.

**Minimal Caddy config:**
```
scrollbase.example.com {
    reverse_proxy localhost:8080
}
```

After doing this:
1. Set `API_KEY` in `.env` to a strong random string.
2. Set `ALLOWED_ORIGINS=https://scrollbase.example.com` in `.env`.
3. Update the extension's **Scrollbase URL** to `https://scrollbase.example.com`.
4. Restart: `docker compose up -d`.

---

## GPU acceleration

Whisper runs on CPU by default. For NVIDIA GPU:

1. Install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html) on the host.
2. Uncomment the `deploy` block in `docker-compose.yml` for both `api` and `worker`:

```yaml
deploy:
  resources:
    reservations:
      devices:
        - driver: nvidia
          count: all
          capabilities: [gpu]
```

3. Restart: `docker compose up -d`.

With a GPU, `WHISPER_MODEL=auto` selects `large-v3`. On CPU it selects `small`.

---

## CasaOS

Use `docker-compose.casaos.yml` for CasaOS — it uses pre-built images from GHCR and stores data in `/DATA/AppData/scrollbase/`.

---

## API endpoints

All endpoints are reachable via the nginx proxy at port **8080**. Direct API access is also available at port **3000**.

If `API_KEY` is set, include it as `X-API-Key: <key>` in every request.

### Ingest

| Method | Path | Description |
|---|---|---|
| `POST` | `/ingest` | Queue a URL for scraping + full pipeline |
| `POST` | `/ingest/batch` | Queue multiple URLs at once |
| `POST` | `/ingest/content` | Accept pre-extracted content from the extension (with optional audio) |
| `GET` | `/detect?url=` | Preview source type and metadata for a URL |

```bash
# Queue a URL
curl -X POST http://localhost:8080/ingest \
  -H "Content-Type: application/json" \
  -H "X-API-Key: your-key" \
  -d '{"url": "https://www.instagram.com/reel/..."}'
# {"job_id": "550e8400-..."}
```

### Jobs

| Method | Path | Description |
|---|---|---|
| `GET` | `/jobs/{id}` | Poll a job: `pending → processing → done / failed` |
| `GET` | `/jobs/stats` | Count of jobs per status |
| `POST` | `/jobs/reset-stuck` | Reset stuck `processing` jobs to `pending` (use after a worker crash) |

### Reels (saved items)

| Method | Path | Description |
|---|---|---|
| `GET` | `/reels` | List all items (`?skip=0&limit=50&source_type=youtube`) |
| `GET` | `/reels/{id}` | Get a single item |
| `PATCH` | `/reels/{id}` | Edit title, summary, category, or notes |
| `DELETE` | `/reels/{id}` | Delete item and its media files |
| `POST` | `/reels/{id}/reprocess` | Clear and re-run the full pipeline |
| `GET` | `/reels/{id}/thumbnail` | Serve the thumbnail image |

### Search

| Method | Path | Description |
|---|---|---|
| `GET` | `/search?q=` | Keyword + semantic search across all items |

### Knowledge

| Method | Path | Description |
|---|---|---|
| `POST` | `/knowledge/ask` | Ask a question — returns a RAG answer with source citations |
| `GET` | `/knowledge/pages` | List generated wiki pages |
| `GET` | `/knowledge/pages/{id}` | Get a single wiki page |
| `POST` | `/knowledge/pages/generate` | Generate a wiki page for a topic (async) |
| `GET` | `/knowledge/pages/generate/{job_id}/status` | Poll page generation status |
| `DELETE` | `/knowledge/pages/{id}` | Delete a wiki page |

### Misc

| Method | Path | Description |
|---|---|---|
| `GET` | `/health` | Liveness check |
| `GET` | `/settings` | Read current instance settings |

---

## Architecture

```
Browser extension / Telegram bot / web UI
              │
              ▼
         POST /ingest  ──►  jobs table (status: pending)
                                      │
                                      ▼
                               worker.py polls
                                      │
              ┌───────────────────────┼──────────────────────┐
              │                       │                      │
    Extension pre-sent           URL scrape             YouTube
    content_ingest=true          (yt-dlp / API)         captions
              │                       │                      │
              └───────────────────────┼──────────────────────┘
                                      │
                              ┌───────▼────────┐
                              │ ffmpeg          │ (video sources only)
                              │ frames + WAV    │
                              └───────┬────────┘
                                      │
                    ┌─────────────────┼──────────────────┐
                    │                 │                   │
               EasyOCR           Whisper           skip (articles)
               (frames)          (audio)
                    │                 │
                    └────────┬────────┘
                             │
                        Claude Haiku
                   (title, summary, category,
                    tags, entities, recipe)
                             │
                      DuckDuckGo enrichment
                      (links for entities)
                             │
                    sentence-transformers
                    (pgvector embedding)
                             │
                      status → done
```

### Services

| Service | Port | Description |
|---|---|---|
| `api` | 3000 | FastAPI — HTTP endpoints + job queue |
| `worker` | — | Polls and runs the processing pipeline (3 concurrent max) |
| `web` | 8080 | React SPA + nginx reverse proxy for API |
| `bot` | — | Telegram bot |
| `db` | 5432 | PostgreSQL 16 + pgvector |

### Volumes

| Volume | Description |
|---|---|
| `scrollbase_data` | Downloaded videos, thumbnails, extracted frames |
| `scrollbase_db` | Postgres data directory |
| `scrollbase_models` | Whisper + embedding model cache (persisted across restarts) |

---

## Troubleshooting

**Jobs stuck in `processing` after a worker crash**

```bash
curl -X POST http://localhost:8080/jobs/reset-stuck -H "X-API-Key: your-key"
```

**First video takes 10+ minutes**

The worker is downloading Whisper and sentence-transformer models. Check logs:

```bash
docker compose logs -f worker
```

**Extension can't reach Scrollbase**

- Confirm the URL in extension settings is `http://localhost:8080` (nginx port), not `3000`.
- If your instance is on another machine, replace `localhost` with its IP or hostname.
- If you set `API_KEY`, make sure the same value is in the extension settings.

**Instagram / TikTok download fails**

The public API may require cookies. Follow the [Cookies setup](#cookies-optional) section above.

**`tsc: Permission denied` in Docker build**

This happens if local `node_modules` (from Windows) are copied into the Linux build context. A `web/.dockerignore` excluding `node_modules` is included in the repo to prevent this.

---

## Updating

```bash
git pull
docker compose up -d --build
```

Database migrations run automatically on API startup.

---

## Contributing

1. Fork the repo and create a feature branch.
2. Follow the existing code style (async-first, no blocking calls in async context).
3. Run the test suite: `cd api && pip install -r requirements-dev.txt && python -m pytest tests/ -v`
4. Open a pull request — describe *what* and *why*.

---

## Licence

AGPL-3.0 — see [LICENSE](LICENSE).  
No additional restrictions apply. As sole copyright holder I also offer alternative commercial licences for anyone who cannot comply with AGPL-3.0 — contact [email protected].
