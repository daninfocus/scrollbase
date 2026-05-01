import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BookMarked, Link, List, X } from 'lucide-react'
import {
  batchIngest, detectUrl, fetchInstagramSaved, getCookieStatus,
  getJob, getJobStats, getTwitterCookieStatus, ingest,
} from '../api'
import { SOURCE_TYPE_MAP } from '../types'
import type { Job, SourceType } from '../types'

const _IG_RE = /https?:\/\/(?:www\.)?instagram\.com\/(reel|p)\/([A-Za-z0-9_-]+)/

function _canonicalize(url: string): string {
  const ig = url.match(_IG_RE)
  if (ig) return `https://www.instagram.com/${ig[1]}/${ig[2]}/`
  return url
}

function parseUrls(raw: string): string[] {
  const urls = raw.split('\n').flatMap((line) => {
    line = line.trim()
    if (line.startsWith('ytdl:')) return [_canonicalize(line.slice(5))]
    if ((line.startsWith('http://') || line.startsWith('https://')) && !line.startsWith('| ')) {
      return [_canonicalize(line)]
    }
    return []
  })
  return [...new Set(urls)]
}

function CredWarn({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-amber-700/50 bg-amber-950/20 rounded px-3 py-2 text-xs text-amber-400 leading-relaxed">
      ⚠ {children}
    </div>
  )
}

// ── Single URL tab ────────────────────────────────────────────────────────────

interface Preview {
  source_type: string
  title?: string
  author?: string
  thumbnail_url?: string
  error?: string
}

function SingleTab({ onClose }: { onClose: () => void }) {
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [transcriptionMode, setTranscriptionMode] = useState<'auto' | 'captions' | 'whisper'>('auto')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [job, setJob] = useState<Job | null>(null)
  const [igCookies, setIgCookies] = useState<boolean | null>(null)
  const [twCookies, setTwCookies] = useState<boolean | null>(null)
  const qc = useQueryClient()
  const detectTimer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    getCookieStatus().then((s) => setIgCookies(s.exists)).catch(() => {})
    getTwitterCookieStatus().then((s) => setTwCookies(s.exists)).catch(() => {})
  }, [])

  useEffect(() => {
    setPreview(null)
    clearTimeout(detectTimer.current)
    const trimmed = url.trim()
    if (!trimmed.startsWith('http')) return
    setPreviewing(true)
    detectTimer.current = setTimeout(async () => {
      try {
        const result = await detectUrl(trimmed)
        setPreview(result)
      } catch {
        // silent
      } finally {
        setPreviewing(false)
      }
    }, 600)
    return () => clearTimeout(detectTimer.current)
  }, [url])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const mode = preview?.source_type === 'youtube' ? transcriptionMode : undefined
      const { job_id } = await ingest(_canonicalize(url.trim()), mode)
      setJob(await getJob(job_id))
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to queue URL')
    } finally {
      setSubmitting(false)
    }
  }

  useEffect(() => {
    if (!job || job.status === 'done' || job.status === 'failed') return
    const t = setInterval(async () => {
      const updated = await getJob(job.id)
      setJob(updated)
      if (updated.status === 'done') qc.invalidateQueries({ queryKey: ['reels'] })
    }, 3_000)
    return () => clearInterval(t)
  }, [job, qc])

  const sourceInfo = preview?.source_type
    ? SOURCE_TYPE_MAP[preview.source_type as SourceType]
    : null

  const showIgWarn = preview?.source_type === 'reel' && igCookies === false
  const showTwWarn = preview?.source_type === 'tweet_thread' && twCookies === false

  if (!job) {
    return (
      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative">
          <Link className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-lead pointer-events-none" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://… Instagram, YouTube, Reddit, Twitter/X, articles…"
            className="w-full bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded-pill pl-10 pr-4 py-2.5 text-sm text-starlight placeholder-lead outline-none transition-colors"
            required
            autoFocus
          />
        </div>

        {previewing && (
          <p className="text-xs text-lead animate-pulse px-1">Detecting source…</p>
        )}

        {preview && !previewing && (
          <div className="bg-graphite border border-lead/20 rounded overflow-hidden">
            <div className="flex gap-3 p-3">
              {preview.thumbnail_url && (
                <img
                  src={preview.thumbnail_url}
                  alt=""
                  className="w-12 h-12 object-cover shrink-0 rounded bg-deep-space"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
                />
              )}
              <div className="min-w-0">
                {sourceInfo && (
                  <span
                    className="inline-block text-[10px] font-medium text-white px-2 py-0.5 mb-1 rounded-full"
                    style={{ backgroundColor: sourceInfo.colour }}
                  >
                    {sourceInfo.label}
                  </span>
                )}
                {preview.title && (
                  <p className="text-xs text-starlight font-medium line-clamp-2">{preview.title}</p>
                )}
                {preview.author && (
                  <p className="text-[10px] text-lead mt-0.5">{preview.author}</p>
                )}
                {preview.error && (
                  <p className="text-[10px] text-amber-400">{preview.error}</p>
                )}
              </div>
            </div>

            {showIgWarn && (
              <div className="border-t border-lead/15 px-3 pb-3">
                <CredWarn>
                  Instagram cookies not set — go to{' '}
                  <span className="text-amber-300 font-medium">Settings ⚙</span>{' '}
                  to upload your cookies.txt or ingestion will fail.
                </CredWarn>
              </div>
            )}
            {showTwWarn && (
              <div className="border-t border-lead/15 px-3 pb-3">
                <CredWarn>
                  Twitter cookies not set — go to{' '}
                  <span className="text-amber-300 font-medium">Settings ⚙</span>{' '}
                  and paste your <code className="text-amber-300">auth_token</code> +{' '}
                  <code className="text-amber-300">ct0</code>, or ingestion will fail.
                </CredWarn>
              </div>
            )}

            {preview.source_type === 'youtube' && (
              <div className="border-t border-lead/15 px-3 py-2.5">
                <p className="text-[11px] text-lead uppercase tracking-wider mb-2">Transcription mode</p>
                <div className="flex gap-1.5">
                  {(['auto', 'captions', 'whisper'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTranscriptionMode(mode)}
                      className={`px-3 py-1 text-xs rounded-full transition-colors ${
                        transcriptionMode === mode
                          ? 'bg-mercury-blue text-white font-medium'
                          : 'bg-midnight-slate text-lead hover:text-silver border border-lead/20'
                      }`}
                    >
                      {mode === 'auto' ? 'Auto' : mode === 'captions' ? 'Captions' : 'Whisper AI'}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-lead mt-1.5">
                  {transcriptionMode === 'captions' && "Use YouTube's built-in captions (fastest)"}
                  {transcriptionMode === 'whisper' && 'Run Whisper locally (more accurate, slower)'}
                  {transcriptionMode === 'auto' && 'Use captions if available, Whisper otherwise'}
                </p>
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="border border-red-900/50 bg-red-950/20 rounded px-3 py-2 text-sm text-red-400">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full bg-mercury-blue hover:bg-[#6175f0] disabled:opacity-30 text-white py-2.5 text-sm font-medium rounded-pill transition-colors"
        >
          {submitting ? 'Queuing…' : 'Process'}
        </button>
      </form>
    )
  }

  const isDone = job.status === 'done'
  const isFailed = job.status === 'failed'
  const isProcessing = job.status === 'processing' || job.status === 'pending'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 bg-graphite border border-lead/20 rounded px-4 py-3">
        {isDone ? (
          <span className="text-mercury-blue text-sm">✓</span>
        ) : isFailed ? (
          <span className="text-red-400 text-sm">✗</span>
        ) : (
          <span className="w-2 h-2 bg-mercury-blue animate-pulse rounded-full shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-starlight">
            {isDone ? 'Done' : isFailed ? 'Failed' : 'Processing…'}
          </p>
          <p className="text-xs text-lead truncate">{url}</p>
        </div>
      </div>

      {isProcessing && (
        <p className="text-xs text-lead text-center">
          First run takes 2–5 min while models load
        </p>
      )}

      {isDone && (
        <button
          onClick={onClose}
          className="w-full bg-mercury-blue hover:bg-[#6175f0] text-white py-2.5 text-sm font-medium rounded-pill transition-colors"
        >
          Done ✓
        </button>
      )}

      {isFailed && (
        <div className="space-y-2">
          <div className="border border-red-900/50 bg-red-950/20 rounded px-3 py-2 text-sm text-red-400 leading-relaxed">
            {job.error}
          </div>
          <button
            onClick={() => setJob(null)}
            className="text-xs text-lead hover:text-silver transition-colors"
          >
            ← Try again
          </button>
        </div>
      )}
    </div>
  )
}

// ── Batch tab ─────────────────────────────────────────────────────────────────

function BatchTab({ onClose, setLocked }: { onClose: () => void; setLocked: (v: boolean) => void }) {
  const [raw, setRaw] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{ queued: number; skipped: number } | null>(null)
  const qc = useQueryClient()

  const urls = parseUrls(raw)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (urls.length === 0) return
    setError('')
    setSubmitting(true)
    setLocked(true)
    try {
      const res = await batchIngest(urls)
      setResult({ queued: res.queued, skipped: res.skipped })
      qc.invalidateQueries({ queryKey: ['reels'] })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to queue URLs')
    } finally {
      setSubmitting(false)
      setLocked(false)
    }
  }

  if (result) {
    return (
      <>
        {result.skipped > 0 && (
          <p className="text-xs text-lead mb-3 text-center">
            {result.skipped} invalid URL{result.skipped !== 1 ? 's' : ''} skipped
          </p>
        )}
        <ProgressView total={result.queued} onClose={onClose} />
      </>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <textarea
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        placeholder={"paste URLs, one per line:\n\nhttps://www.instagram.com/reel/…\nhttps://youtu.be/…\nhttps://reddit.com/r/…"}
        rows={8}
        className="w-full bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded px-4 py-3 text-sm text-starlight placeholder-lead outline-none transition-colors resize-none"
        autoFocus
      />
      <div className="flex items-center justify-between text-xs text-lead">
        <span>{urls.length > 0 ? `${urls.length} URL${urls.length !== 1 ? 's' : ''} detected` : 'No URLs detected yet'}</span>
      </div>
      {error && (
        <div className="border border-red-900/50 bg-red-950/20 rounded px-3 py-2 text-sm text-red-400">{error}</div>
      )}
      <button
        type="submit"
        disabled={submitting || urls.length === 0}
        className="w-full bg-mercury-blue hover:bg-[#6175f0] disabled:opacity-30 text-white py-2.5 text-sm font-medium rounded-pill transition-colors"
      >
        {submitting ? 'Queuing…' : `Queue ${urls.length || ''} item${urls.length !== 1 ? 's' : ''}`}
      </button>
    </form>
  )
}

// ── Shared progress view ──────────────────────────────────────────────────────

function ProgressView({ total, onClose }: { total: number; onClose: () => void }) {
  const [done, setDone] = useState(0)
  const [failed, setFailed] = useState(0)
  const qc = useQueryClient()

  useEffect(() => {
    if (total === 0) return
    const t = setInterval(async () => {
      try {
        const stats = await getJobStats()
        setDone(stats.done)
        setFailed(stats.failed)
        if (stats.pending + stats.processing === 0) {
          qc.invalidateQueries({ queryKey: ['reels'] })
        }
      } catch { /* ignore */ }
    }, 4_000)
    return () => clearInterval(t)
  }, [total, qc])

  const progress = total > 0 ? Math.min((done + failed) / total, 1) : 0
  const pct = Math.round(progress * 100)
  const allDone = done + failed >= total

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex justify-between text-xs text-lead">
          <span>{done} / {total} processed</span>
          {failed > 0 && <span className="text-red-400">{failed} failed</span>}
        </div>
        <div className="w-full bg-graphite rounded-full h-1.5 overflow-hidden">
          <div
            className="h-full bg-mercury-blue transition-all duration-500 rounded-full"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="text-xs text-lead text-center">
          {allDone ? 'All done — check your library' : 'Processing in background…'}
        </p>
      </div>

      <button
        onClick={onClose}
        className={`w-full py-2.5 text-sm font-medium rounded-pill transition-colors ${
          allDone
            ? 'bg-mercury-blue hover:bg-[#6175f0] text-white'
            : 'bg-graphite hover:bg-[#2d2d3e] text-silver border border-lead/20'
        }`}
      >
        {allDone ? 'Done ✓' : 'Close — continues in background'}
      </button>
    </div>
  )
}

// ── Instagram saved tab ───────────────────────────────────────────────────────

function InstagramTab({ onClose, setLocked }: { onClose: () => void; setLocked: (v: boolean) => void }) {
  const [username, setUsername] = useState('')
  const [fetching, setFetching] = useState(false)
  const [fetchError, setFetchError] = useState('')
  const [urls, setUrls] = useState<string[] | null>(null)
  const [queuing, setQueuing] = useState(false)
  const [result, setResult] = useState<{ queued: number; skipped: number } | null>(null)
  const [igCookies, setIgCookies] = useState<boolean | null>(null)
  const qc = useQueryClient()

  useEffect(() => {
    getCookieStatus().then((s) => setIgCookies(s.exists)).catch(() => {})
  }, [])

  async function handleFetch(e: React.FormEvent) {
    e.preventDefault()
    setFetchError('')
    setUrls(null)
    setFetching(true)
    setLocked(true)
    try {
      const res = await fetchInstagramSaved(username)
      setUrls(res.urls)
    } catch (err: unknown) {
      setFetchError(err instanceof Error ? err.message : 'Failed to fetch saved posts')
    } finally {
      setFetching(false)
      setLocked(false)
    }
  }

  async function handleQueueAll() {
    if (!urls?.length) return
    setQueuing(true)
    try {
      const res = await batchIngest(urls)
      setResult({ queued: res.queued, skipped: res.skipped })
      qc.invalidateQueries({ queryKey: ['reels'] })
    } finally {
      setQueuing(false)
    }
  }

  return (
    <div className="space-y-3">
      {!result ? (
        <>
          {igCookies === false && (
            <CredWarn>
              No Instagram cookies set — upload your cookies.txt in{' '}
              <span className="text-amber-300 font-medium">Settings ⚙</span> first.
            </CredWarn>
          )}

          <p className="text-xs text-lead leading-relaxed">
            Fetches all your Instagram saved posts using your cookies file.
          </p>

          <form onSubmit={handleFetch} className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-lead text-sm">@</span>
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value.replace('@', ''))}
                placeholder="your_username"
                className="w-full bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded-pill pl-8 pr-4 py-2 text-sm text-starlight placeholder-lead outline-none transition-colors"
                required
                autoFocus
              />
            </div>
            <button
              type="submit"
              disabled={fetching || !username}
              className="shrink-0 bg-graphite hover:bg-[#2d2d3e] disabled:opacity-40 text-silver border border-lead/20 rounded-pill px-4 py-2 text-sm transition-colors"
            >
              {fetching ? '…' : 'Fetch'}
            </button>
          </form>

          {fetching && (
            <p className="text-xs text-amber-400/80 text-center border border-amber-700/40 bg-amber-950/20 rounded px-3 py-2">
              Scanning saved posts… keep this open
            </p>
          )}
          {fetchError && (
            <div className="border border-red-900/50 bg-red-950/20 rounded px-3 py-2 text-sm text-red-400">{fetchError}</div>
          )}

          {urls !== null && urls.length === 0 && (
            <p className="text-xs text-lead text-center">
              No reels found — check username and cookies
            </p>
          )}

          {urls !== null && urls.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm text-silver text-center">
                <span className="text-starlight font-medium">{urls.length}</span> saved reels found
              </p>
              <button
                onClick={handleQueueAll}
                disabled={queuing}
                className="w-full bg-mercury-blue hover:bg-[#6175f0] disabled:opacity-30 text-white py-2.5 text-sm font-medium rounded-pill transition-colors"
              >
                {queuing ? 'Queuing…' : `Queue all ${urls.length} reels`}
              </button>
            </div>
          )}
        </>
      ) : (
        <ProgressView total={result.queued} onClose={onClose} />
      )}
    </div>
  )
}

// ── Modal shell ───────────────────────────────────────────────────────────────

type ModalTab = 'single' | 'batch' | 'instagram'

export function IngestModal({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<ModalTab>('single')
  const [locked, setLocked] = useState(false)

  const close = locked ? undefined : onClose

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={close} />

      <div className="relative bg-midnight-slate border border-lead/20 rounded w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-lead/15 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-starlight">Add content</h2>
            <p className="text-xs text-lead mt-0.5">
              Instagram · YouTube · Reddit · Twitter/X · articles
            </p>
          </div>
          <button
            onClick={close}
            disabled={locked}
            className="text-lead hover:text-starlight transition-colors disabled:opacity-20"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-lead/15 px-3 pt-3 gap-1">
          {([
            { key: 'single', icon: <Link className="w-3 h-3" />, label: 'Single' },
            { key: 'batch',  icon: <List className="w-3 h-3" />, label: 'Batch' },
            { key: 'instagram', icon: <BookMarked className="w-3 h-3" />, label: 'Saved' },
          ] as { key: ModalTab; icon: React.ReactNode; label: string }[]).map(({ key, icon, label }) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-1.5 px-4 py-2 text-xs rounded-t transition-colors border-b-2 -mb-px ${
                tab === key
                  ? 'text-starlight border-mercury-blue'
                  : 'text-lead hover:text-silver border-transparent'
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === 'single'    && <SingleTab onClose={onClose} />}
          {tab === 'batch'     && <BatchTab onClose={onClose} setLocked={setLocked} />}
          {tab === 'instagram' && <InstagramTab onClose={onClose} setLocked={setLocked} />}
        </div>
      </div>
    </div>
  )
}
