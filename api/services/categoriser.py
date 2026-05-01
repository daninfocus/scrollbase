import json
import logging
import re

import anthropic

logger = logging.getLogger(__name__)

_SYSTEM = """\
You are a video content analyser. Given a transcript, OCR text from video frames, and a URL, \
return ONLY valid JSON with these fields:
{
  "title": "clean descriptive title",
  "summary": "2-3 sentence summary",
  "category": "one of: Cooking, Woodworking, Wildlife, Language, Tech, Fitness, Music, Other",
  "tags": ["array", "of", "relevant", "tags"],
  "language": "ISO 639-1 language code",
  "entities": [
    {
      "type": "one of: song, artist, album, book, movie, person, brand, other",
      "name": "entity name",
      "artist": "for songs/albums — omit if not applicable",
      "author": "for books — omit if not applicable",
      "year": "release year if known — omit if unknown",
      "aka": "well-known alternative name — omit if not applicable"
    }
  ],
  "recipe": {
    "name": "dish name",
    "servings": "e.g. 2 or omit if unknown",
    "prep_time": "e.g. 10 min or omit if unknown",
    "cook_time": "e.g. 25 min or omit if unknown",
    "ingredients": ["quantity + ingredient, one per item"],
    "steps": ["Step written as a clear instruction, one action per step"],
    "tips": ["any extra tips or notes mentioned — omit array if none"]
  }
}
Set "recipe" to null if the content is not a recipe or cooking instruction.
Only include entities clearly identifiable from the content. Use an empty array if none found.
Return nothing but the JSON object. No markdown, no explanation."""


async def categorise(transcript: str, ocr_text: str, url: str, api_key: str) -> dict:
    client = anthropic.AsyncAnthropic(api_key=api_key)

    user_content = (
        f"URL: {url}\n\n"
        f"Transcript:\n{transcript[:4000]}\n\n"
        f"OCR text:\n{ocr_text[:2000]}"
    )

    message = await client.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=2048,
        system=_SYSTEM,
        messages=[{"role": "user", "content": user_content}],
    )

    raw = message.content[0].text.strip()

    # Strip markdown code fences the model sometimes adds despite instructions
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw)
        raw = raw.strip()

    try:
        return json.loads(raw)
    except json.JSONDecodeError as exc:
        logger.error("Categoriser returned invalid JSON: %r", raw)
        raise RuntimeError(f"Categoriser returned invalid JSON: {exc}") from exc
