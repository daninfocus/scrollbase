import asyncpg
import logging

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

CREATE TABLE IF NOT EXISTS reels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url TEXT UNIQUE,
  title TEXT,
  summary TEXT,
  transcript TEXT,
  ocr_text TEXT,
  category_id INTEGER REFERENCES categories(id),
  language TEXT,
  duration_seconds INTEGER,
  thumbnail_path TEXT,
  video_path TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS tags (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL
);

CREATE TABLE IF NOT EXISTS reel_tags (
  reel_id UUID REFERENCES reels(id) ON DELETE CASCADE,
  tag_id INTEGER REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (reel_id, tag_id)
);

CREATE TABLE IF NOT EXISTS reel_embeddings (
  reel_id UUID PRIMARY KEY REFERENCES reels(id) ON DELETE CASCADE,
  embedding vector({embed_dim})
);

ALTER TABLE reels ADD COLUMN IF NOT EXISTS entities JSONB;
ALTER TABLE reels ADD COLUMN IF NOT EXISTS recipe JSONB;
ALTER TABLE reels ADD COLUMN IF NOT EXISTS notes TEXT;

-- Phase 2: multi-source ingestion
ALTER TABLE reels ADD COLUMN IF NOT EXISTS source_type TEXT DEFAULT 'reel';
ALTER TABLE reels ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{{}}';
ALTER TABLE reels ADD COLUMN IF NOT EXISTS author TEXT;
ALTER TABLE reels ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE reels ADD COLUMN IF NOT EXISTS word_count INTEGER;

CREATE INDEX IF NOT EXISTS reels_source_type_idx ON reels(source_type);

-- Phase 2: RAG chunks (sentence-transformers, same model as reel_embeddings)
CREATE TABLE IF NOT EXISTS reel_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id UUID REFERENCES reels(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  content TEXT NOT NULL,
  source TEXT NOT NULL,
  embedding vector({embed_dim})
);

-- Resize embedding column if it was created with a different dimension (e.g. old 1536-dim OpenAI)
DO $$
DECLARE cur_dim INT;
BEGIN
  SELECT a.atttypmod INTO cur_dim
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
  WHERE c.relname = 'reel_chunks' AND a.attname = 'embedding' AND a.attnum > 0;
  IF cur_dim IS NOT NULL AND cur_dim != {embed_dim} THEN
    ALTER TABLE reel_chunks DROP COLUMN embedding;
    ALTER TABLE reel_chunks ADD COLUMN embedding vector({embed_dim});
    RAISE NOTICE 'reel_chunks.embedding resized % → {embed_dim}', cur_dim;
  END IF;
END $$;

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

-- Phase 2: auto-generated knowledge pages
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


async def create_pool() -> asyncpg.Pool:
    return await asyncpg.create_pool(settings.database_url)


async def init_db(pool: asyncpg.Pool) -> None:
    sql = _CREATE_SQL.format(embed_dim=settings.embed_dim)
    async with pool.acquire() as conn:
        await conn.execute(sql)
    logger.info("Database initialised (embed_dim=%d)", settings.embed_dim)
