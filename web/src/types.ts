export interface Recipe {
  name?: string
  servings?: string
  prep_time?: string
  cook_time?: string
  ingredients: string[]
  steps: string[]
  tips?: string[]
}

// Step-by-step content that isn't a recipe; steps are in the creator's own words.
export type Guide = Pick<Recipe, 'name' | 'steps' | 'tips'>

export interface Entity {
  type: 'song' | 'artist' | 'album' | 'book' | 'movie' | 'person' | 'brand' | 'other'
  name: string
  artist?: string
  author?: string
  year?: string
  aka?: string
}

export interface Reel {
  id: string
  url: string | null
  title: string | null
  summary: string | null
  transcript: string | null
  ocr_text: string | null
  category_id: number | null
  language: string | null
  duration_seconds: number | null
  thumbnail_path: string | null
  video_path: string | null
  created_at: string
  processed_at: string | null
  tags: string[]
  entities: Entity[]
  recipe: Recipe | null
  guide: Guide | null
  notes: string | null
  // Phase 2
  source_type: string
  metadata: Record<string, unknown> | null
  author: string | null
  published_at: string | null
  word_count: number | null
}

export interface KnowledgePage {
  id: string
  topic: string
  category_id: number | null
  content: string
  reel_ids: string[]
  generated_at: string
  updated_at: string
}

export interface KnowledgePageSummary {
  id: string
  topic: string
  category_id: number | null
  generated_at: string
  updated_at: string
  reel_count: number
}

export interface AskResult {
  answer: string
  sources: Array<{
    reel_id: string
    title: string
    chunk_index: number
    content: string
    source_type: string
    score: number
  }>
  chunks_used: number
}

export type SourceType = 'reel' | 'youtube' | 'article' | 'tweet_thread' | 'reddit'

export const SOURCE_TYPE_MAP: Record<SourceType, { label: string; icon: string; colour: string }> = {
  reel:         { label: 'Reel',     icon: '🎬', colour: '#C2255C' },
  youtube:      { label: 'YouTube',  icon: '▶',  colour: '#E03131' },
  article:      { label: 'Article',  icon: '📰', colour: '#1971C2' },
  tweet_thread: { label: 'Thread',   icon: '𝕏',  colour: '#000000' },
  reddit:       { label: 'Reddit',   icon: '🟠', colour: '#E8590C' },
}

export interface Job {
  id: string
  reel_id: string
  status: 'pending' | 'processing' | 'done' | 'failed'
  error: string | null
  created_at: string
  updated_at: string
}

// Mirrors the seed data in database.py — id order matches INSERT order
export const CATEGORY_MAP: Record<number, { name: string; colour: string; icon: string }> = {
  1: { name: 'Cooking',     colour: '#2F9E44', icon: '🍳' },
  2: { name: 'Woodworking', colour: '#E67700', icon: '🪵' },
  3: { name: 'Wildlife',    colour: '#1971C2', icon: '🦌' },
  4: { name: 'Language',    colour: '#7048E8', icon: '🗣' },
  5: { name: 'Tech',        colour: '#0C8599', icon: '💻' },
  6: { name: 'Fitness',     colour: '#C92A2A', icon: '💪' },
  7: { name: 'Music',       colour: '#862E9C', icon: '🎵' },
  8: { name: 'Other',       colour: '#495057', icon: '📁' },
}
