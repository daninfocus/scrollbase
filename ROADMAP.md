# Roadmap

Where Scrollbase is going. Rough order, not dates.

## In progress — Instagram-only rescope (v3)

Scrollbase started as a general "save anything" tool: a backend that downloaded
from a dozen sources with yt-dlp. Server-side downloading from Instagram is the
part that broke most often, so capture is moving into the browser extension and
the backend is becoming a processing pipeline that only ever receives files.

- [x] Extension syncs **saved posts** rather than one page at a time, in its own
      tab, with a page cursor so an interrupted sync resumes
- [x] Extension downloads the media and uploads it to `POST /ingest`;
      `POST /ingest/known` lets it skip what the library already has
- [x] Drop the server-side downloader, the per-source ingesters, the URL router
      and the Telegram bot
- [ ] Rewrite the README around the new single-source flow
- [ ] Rate-limit and size-cap the upload endpoint properly
- [ ] Fill out `api/tests/test_pipeline.py` so the new ingest path is covered end to end

## Next

- **Re-sync and backfill.** Re-run categorisation/embedding over existing rows
  after a prompt or model change, without re-uploading the media.
- **Chunked retrieval.** `services/chunker.py` is in, but RAG answers still need
  tuning: chunk size, how many chunks per answer, citation accuracy.
- **Library UI.** Filters that match the new metadata, and a less awkward
  detail view for multi-image posts.
- **Knowledge pages.** Generation works; it needs refresh-on-new-content and a
  way to pin or edit a page by hand.

## Later

- **Deployment story.** GHCR images and the CasaOS compose file exist but aren't
  verified from a clean machine; the first-boot model download needs progress
  the UI can show.
- **Export.** Markdown/JSON dump of the library, so the data outlives the app.
- **Second source.** Only once the Instagram path is solid, and only through the
  extension — no server-side scraping.

## Out of scope here

A desktop app with on-demand screen capture is sketched in
[docs/desktop-app.md](docs/desktop-app.md). It is intended as a **separate
repository**; that doc lives here only because it is the current design notes.

Always-on screen recording, continuous OCR and background logging are
deliberately not planned.
