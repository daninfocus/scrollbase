import json
import logging

import asyncpg

from config import settings

logger = logging.getLogger(__name__)

_CREATE_SQL = """
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  colour TEXT DEFAULT '#3B5BDB',
  icon TEXT DEFAULT '📁'
);

-- One row per saved Instagram post (reel, photo or carousel).
CREATE TABLE IF NOT EXISTS reels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shortcode TEXT UNIQUE NOT NULL,
  url TEXT NOT NULL,
  media_type TEXT NOT NULL,          -- reel | photo | carousel
  author TEXT,
  caption TEXT,
  taken_at TIMESTAMPTZ,
  title TEXT,
  summary TEXT,
  transcript TEXT,
  ocr_text TEXT,
  category_id INTEGER REFERENCES categories(id),
  language TEXT,
  duration_seconds INTEGER,
  thumbnail_path TEXT,
  entities JSONB,
  recipe JSONB,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

ALTER TABLE reels ADD COLUMN IF NOT EXISTS guide JSONB;  -- non-recipe step-by-step content

CREATE TABLE IF NOT EXISTS tags (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS reel_tags (
  reel_id UUID REFERENCES reels(id) ON DELETE CASCADE,
  tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (reel_id, tag_id)
);

-- Single embedding store: used by both /search and RAG.
CREATE TABLE IF NOT EXISTS reel_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id UUID REFERENCES reels(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  embedding vector({embed_dim})
);

CREATE INDEX IF NOT EXISTS reel_chunks_reel_idx ON reel_chunks(reel_id);

DO $$
BEGIN
  IF (SELECT COUNT(*) FROM reel_chunks) >= 100 AND NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'reel_chunks_embedding_idx'
  ) THEN
    CREATE INDEX reel_chunks_embedding_idx
      ON reel_chunks USING ivfflat (embedding vector_cosine_ops) WITH (lists = 10);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS knowledge_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  topic TEXT UNIQUE NOT NULL,
  category_id INTEGER REFERENCES categories(id),
  content TEXT NOT NULL,
  reel_ids UUID[] NOT NULL DEFAULT '{{}}',
  generated_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id UUID REFERENCES reels(id) ON DELETE CASCADE,
  status TEXT DEFAULT 'pending',
  error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO categories (name, colour, icon) VALUES
  ('Cooking',     '#2F9E44', '🍳'),
  ('Woodworking', '#E67700', '🪵'),
  ('Wildlife',    '#1971C2', '🦌'),
  ('Language',    '#7048E8', '🗣'),
  ('Tech',        '#0C8599', '💻'),
  ('Fitness',     '#C92A2A', '💪'),
  ('Music',       '#862E9C', '🎵'),
  ('Other',       '#495057', '📁')
ON CONFLICT DO NOTHING;
"""


async def _init_conn(conn: asyncpg.Connection) -> None:
    # JSONB columns round-trip as Python objects — no json.loads/dumps at call sites.
    await conn.set_type_codec(
        "jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog"
    )


async def create_pool() -> asyncpg.Pool:
    return await asyncpg.create_pool(settings.database_url, init=_init_conn)


async def init_db(pool: asyncpg.Pool) -> None:
    sql = _CREATE_SQL.format(embed_dim=settings.embed_dim)
    async with pool.acquire() as conn:
        await conn.execute(sql)
    logger.info("Database initialised (embed_dim=%d)", settings.embed_dim)
