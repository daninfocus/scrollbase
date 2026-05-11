"""
Scrollbase Telegram bot.

Send or forward any short-form video URL to this bot and it will ingest it
into your Scrollbase library, then report back when processing finishes.

Env vars (all required unless noted):
  TELEGRAM_BOT_TOKEN  — token from @BotFather
  API_URL             — internal base URL of the api service (default: http://api:3000)
  ALLOWED_USER_IDS    — optional comma-separated list of Telegram user IDs allowed
                        to use the bot; leave unset to allow anyone
"""

import asyncio
import logging
import os
import re
from urllib.parse import urlparse

import httpx
from telegram import Update
from telegram.ext import Application, CommandHandler, ContextTypes, MessageHandler, filters

logging.basicConfig(
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    level=logging.INFO,
)
log = logging.getLogger("scrollbase.bot")

TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
API_URL = os.environ.get("API_URL", "http://api:3000")
API_KEY = os.environ.get("API_KEY", "")
_ALLOWED_RAW = os.environ.get("ALLOWED_USER_IDS", "")
ALLOWED_IDS: set[int] = (
    {int(x.strip()) for x in _ALLOWED_RAW.split(",") if x.strip()}
    if _ALLOWED_RAW
    else set()
)

POLL_INTERVAL = 5   # seconds between job status checks
POLL_TIMEOUT  = 600 # give up after 10 minutes


def _extract_url(text: str) -> str | None:
    """Return the first http(s) URL found in text, or None."""
    match = re.search(r'https?://\S+', text)
    return match.group(0).rstrip(".,)>") if match else None


def _is_allowed(user_id: int) -> bool:
    return not ALLOWED_IDS or user_id in ALLOWED_IDS


async def cmd_start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not _is_allowed(update.effective_user.id):
        return
    await update.message.reply_text(
        "👋 *Scrollbase bot*\n\n"
        "Send or forward any reel / short link and I'll add it to your library.\n\n"
        "Supported: Instagram, TikTok, YouTube Shorts, Twitter/X, and more.",
        parse_mode="Markdown",
    )


async def cmd_help(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await cmd_start(update, context)


async def handle_message(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    user = update.effective_user
    if not _is_allowed(user.id):
        await update.message.reply_text("⛔ You are not authorised to use this bot.")
        return

    text = update.message.text or update.message.caption or ""
    url = _extract_url(text)

    if not url:
        await update.message.reply_text(
            "Please send a video URL (Instagram, TikTok, YouTube Shorts…)."
        )
        return

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        await update.message.reply_text("⚠️ Only http/https URLs are supported.")
        return

    status_msg = await update.message.reply_text("⏳ Queuing…")

    _headers = {"X-API-Key": API_KEY} if API_KEY else {}
    async with httpx.AsyncClient(base_url=API_URL, timeout=30, headers=_headers) as client:
        try:
            resp = await client.post("/ingest", json={"url": url})
            resp.raise_for_status()
        except httpx.HTTPStatusError as exc:
            detail = exc.response.json().get("detail", exc.response.text)
            await status_msg.edit_text(f"❌ Failed to queue:\n`{detail}`", parse_mode="Markdown")
            return
        except Exception as exc:
            await status_msg.edit_text(f"❌ Could not reach Scrollbase API:\n`{exc}`", parse_mode="Markdown")
            return

        job_id = resp.json()["job_id"]
        await status_msg.edit_text("⏳ Processing… (this can take a few minutes on first run)")

        # Poll until done / failed / timeout
        elapsed = 0
        while elapsed < POLL_TIMEOUT:
            await asyncio.sleep(POLL_INTERVAL)
            elapsed += POLL_INTERVAL
            try:
                job_resp = await client.get(f"/jobs/{job_id}")
                job_resp.raise_for_status()
                job = job_resp.json()
            except Exception:
                continue  # transient error — keep polling

            status = job.get("status")

            if status == "done":
                reel_id = job.get("reel_id", "")
                await status_msg.edit_text(
                    f"✅ *Done!* Reel saved to your library.\n\n"
                    f"Open Scrollbase and search for it, or browse by category.",
                    parse_mode="Markdown",
                )
                return

            if status == "failed":
                error = job.get("error") or "Unknown error"
                await status_msg.edit_text(
                    f"❌ *Processing failed*\n\n`{error}`",
                    parse_mode="Markdown",
                )
                return

        await status_msg.edit_text(
            "⌛ Still processing after 10 minutes — check your Scrollbase library later."
        )


def main() -> None:
    if not TOKEN:
        log.info("TELEGRAM_BOT_TOKEN not set — bot disabled")
        return
    app = Application.builder().token(TOKEN).build()
    app.add_handler(CommandHandler("start", cmd_start))
    app.add_handler(CommandHandler("help", cmd_help))
    app.add_handler(MessageHandler(filters.TEXT & ~filters.COMMAND, handle_message))

    log.info("Scrollbase Telegram bot starting (polling)…")
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
