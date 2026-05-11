import type { AskResult, Job, KnowledgePage, KnowledgePageSummary, Reel } from './types'
import { getApiKey } from './auth'

const BASE = '/api'

function apiHeaders(extra?: HeadersInit): HeadersInit {
  const key = getApiKey()
  return key ? { 'X-API-Key': key, ...extra } : { ...extra }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: apiHeaders(init?.headers as HeadersInit | undefined),
  })
  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('scrollbase:unauthorized'))
    throw new Error('Unauthorized')
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.detail ?? `HTTP ${res.status}`)
  }
  if (res.status === 204) return undefined as T
  return res.json()
}

export async function fetchReels(
  skip = 0,
  limit = 100,
  sourceType?: string,
): Promise<{ reels: Reel[]; total: number }> {
  let url = `${BASE}/reels?skip=${skip}&limit=${limit}`
  if (sourceType) url += `&source_type=${encodeURIComponent(sourceType)}`
  const res = await fetch(url, { headers: apiHeaders() })
  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('scrollbase:unauthorized'))
    throw new Error('Unauthorized')
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const total = parseInt(res.headers.get('X-Total-Count') ?? '0', 10)
  const reels: Reel[] = await res.json()
  return { reels, total }
}

export function searchReels(q: string, semantic = true): Promise<Reel[]> {
  return request(`/search?q=${encodeURIComponent(q)}&semantic=${semantic}`)
}

export async function detectUrl(url: string): Promise<{
  source_type: string
  title?: string
  author?: string
  thumbnail_url?: string
  error?: string
}> {
  return request(`/detect?url=${encodeURIComponent(url)}`)
}

export async function ingest(url: string, transcription_mode?: string): Promise<{ job_id: string }> {
  return request('/ingest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, transcription_mode }),
  })
}

export async function batchIngest(
  urls: string[],
): Promise<{ queued: number; skipped: number; job_ids: string[] }> {
  return request('/ingest/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls }),
  })
}

export function getJob(id: string): Promise<Job> {
  return request(`/jobs/${id}`)
}

export function getJobStats(): Promise<{ pending: number; processing: number; done: number; failed: number }> {
  return request('/jobs/stats')
}

export function getReel(id: string): Promise<Reel> {
  return request(`/reels/${id}`)
}

export function reprocessReel(id: string): Promise<Job> {
  return request(`/reels/${id}/reprocess`, { method: 'POST' })
}

export function deleteReel(id: string): Promise<void> {
  return request(`/reels/${id}`, { method: 'DELETE' })
}

export async function fetchThumbnailBlob(id: string): Promise<string | null> {
  try {
    const res = await fetch(`${BASE}/reels/${id}/thumbnail`, { headers: apiHeaders() })
    if (!res.ok) return null
    return URL.createObjectURL(await res.blob())
  } catch {
    return null
  }
}

export function updateReel(id: string, body: { notes?: string; url?: string }): Promise<import('./types').Reel> {
  return request(`/reels/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function getCookieStatus(): Promise<{ exists: boolean; updated_at: string | null }> {
  return request('/settings/cookies')
}

export async function getTwitterCookieStatus(): Promise<{ exists: boolean; updated_at: string | null }> {
  return request('/settings/twitter-cookies')
}

export async function saveTwitterCookies(cookies: string): Promise<{ exists: boolean; updated_at: string | null }> {
  return request('/settings/twitter-cookies', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cookies }),
  })
}

export async function fetchInstagramSaved(
  username: string,
): Promise<{ urls: string[]; count: number }> {
  return request('/settings/instagram/saved', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  })
}

export async function uploadCookies(file: File): Promise<{ exists: boolean; updated_at: string | null }> {
  const fd = new FormData()
  fd.append('file', file)
  return request('/settings/cookies', { method: 'POST', body: fd })
}

// ── Knowledge / RAG ──────────────────────────────────────────────────────────

export function askQuestion(question: string, category?: number): Promise<AskResult> {
  return request('/knowledge/ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question, category: category ?? null }),
  })
}

export function listKnowledgePages(): Promise<KnowledgePageSummary[]> {
  return request('/knowledge/pages')
}

export function getKnowledgePage(id: string): Promise<KnowledgePage> {
  return request(`/knowledge/pages/${id}`)
}

export function deleteKnowledgePage(id: string): Promise<void> {
  return request(`/knowledge/pages/${id}`, { method: 'DELETE' })
}

export function generateKnowledgePage(
  topic: string,
  category_id?: number,
): Promise<{ job_id: string }> {
  return request('/knowledge/pages/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, category_id: category_id ?? null }),
  })
}

export function getGenerationStatus(jobId: string): Promise<{
  status: 'pending' | 'processing' | 'done' | 'failed'
  page_id: string | null
  error: string | null
}> {
  return request(`/knowledge/pages/generate/${jobId}/status`)
}
