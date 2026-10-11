# Scrollbase Desktop — Project Definition

Status: draft, pre-scaffold
Relationship to this repo: **separate project/repo**. This doc lives here only because it's the design source of truth right now; move or link it once the new repo exists.

## Pitch

One installable desktop app that combines:
- The existing Scrollbase web UI (`web/`), wrapped as the app's main window — library, ask/RAG, knowledge pages.
- On-demand capture: hotkey → grab what's on screen → same processing pipeline (summarize, categorize, embed, search).

Desktop-first positioning: not "another Scrollbase feature," a standalone installable product. Global hotkey works anywhere on the OS, not just in a browser tab.

## Scope: on-demand only

No always-on/real-time screen reading, no background recording, no continuous OCR/logging. Capture only fires when the user triggers it (hotkey / tray icon). Real-time capture is a different, more sensitive product — explicitly out of scope.

## Two-tier architecture (local first, hosted later)

The same client app, two possible backends. **Build the local tier first.**

### Local tier — build this first
- Storage: SQLite + a vector extension (`sqlite-vec`), not Postgres/pgvector. A single-user desktop app doesn't need a server database, and this avoids requiring Docker for the free path — genuinely install-and-go.
- OCR: EasyOCR running on-device (already used server-side today, reuse the same approach — `api/services/ocr.py` is the reference implementation).
- Transcription (if/when needed for captured video/audio): local Whisper (e.g. `faster-whisper`), on-device.
- LLM calls (summarization, categorization, embeddings): **cannot be local** — these are Claude API calls. User brings their own Anthropic API key (BYOK), stored locally. Everything else stays on the user's machine; only the direct Anthropic calls leave it, under the user's own key/billing.
- No Scrollbase-run infrastructure involved in this tier at all — it's a fully self-contained local app.

### Hosted tier — later, monetization path
- Reuses the existing Postgres+pgvector / worker / API / docker-compose stack as-is — this becomes the paid, Scrollbase-operated backend.
- Same desktop client, just pointed at a hosted server instead of local SQLite — for users who don't want to manage a Claude key, don't have a machine that handles local Whisper/OCR well, or want cross-device sync.
- Not being designed in detail yet; the current backend already does the job, so this is mostly a "point the client elsewhere" exercise once it exists. Revisit after local tier ships.

## How capture talks to the local backend

Mirrors the existing `/ingest/content` contract (`api/routers/ingest.py`) conceptually, but against the local SQLite store instead of the network API:
- `url`, `source_type`, `title`, `body_text`, `author`, `metadata` — same shape.
- Screenshots need a synthetic `url` (no natural URL exists) — e.g. `capture://<uuid>`.
- New `source_type`: `screenshot` (or `capture`), so it's distinguishable in the library UI.
- OCR runs on the captured image locally, feeding `body_text`, same as EasyOCR does server-side today for video frames.

## Open questions

1. **Capture UX**: full-screen shot vs. drag-to-select region vs. active-window capture. Region select is the more useful default but is more work (overlay window, per-OS screenshot APIs).
2. **Tech stack**: Tauri (Rust core + webview, can host the existing React `web/` UI directly, small binary, has screenshot/global-hotkey plugins, cross-platform) vs. Electron vs. native per-OS. Leaning Tauri.
3. **Reusing `web/`**: does the existing React app run as-is inside a Tauri webview pointed at `localhost` (local API layer), or does it need a local-mode API shim since today it expects the FastAPI/Postgres backend? Likely needs a thin local API layer (same route shapes, SQLite-backed) so the frontend doesn't need to know which tier it's talking to.
4. **Working name**: TBD.

## Non-goals for v1 (local tier)

- No continuous/background capture.
- No hosted/paid tier work yet — architecture is designed for it, not built.
- No mobile client.
- No local LLM — categorization/summarization stays Claude-via-API (BYOK), even in local mode.

## Next steps

1. Decide open questions #1–#3 (capture UX, stack, how `web/` gets served locally).
2. Scaffold new repo: Tauri shell + local API layer (SQLite + sqlite-vec) implementing the same route shapes as `api/routers/ingest.py` / reels endpoints, enough to serve the existing `web/` build.
3. Prototype: hotkey → screenshot → local OCR → local store → confirm it shows up in the (locally-served) web UI.
4. Hosted tier: revisit once local tier works, by pointing the same client at the existing Postgres/Docker backend instead.
