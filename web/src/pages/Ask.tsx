import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowUp, ChevronDown, ChevronRight, Loader2, Search, Sparkles, ArrowRight,
} from 'lucide-react'
import { askQuestion, getReel } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { AskResult, Reel, SourceType } from '../types'
import { ReelDetail } from '../components/ReelDetail'
import { Avatar, Chip, SectionLabel, type Accent } from '../components/ui'

const SOURCE_ACCENT: Record<SourceType, Accent> = {
  reel: 'violet', youtube: 'orange', article: 'sky', tweet_thread: 'neutral', reddit: 'orange',
}

const STAGES = [
  'Embedding your question',
  'Searching across your library',
  'Ranking the most relevant passages',
  'Synthesising an answer with citations',
]

// ── Thinking / reasoning trace ────────────────────────────────────────────────

function ThinkingTrace() {
  const [step, setStep] = useState(0)
  const [open, setOpen] = useState(true)

  useEffect(() => {
    const t = setInterval(() => setStep((s) => Math.min(s + 1, STAGES.length - 1)), 850)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="bg-bg-card border border-border rounded-2xl shadow-card overflow-hidden animate-fade-in">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2.5 px-4 py-3 text-left"
      >
        <Loader2 className="w-4 h-4 text-emerald animate-spin shrink-0" />
        <span className="text-[13px] font-medium text-ink">Thinking</span>
        <span className="text-[11px] text-ink-subtle">· reasoning over your library</span>
        <span className="ml-auto text-ink-subtle">
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </span>
      </button>
      {open && (
        <div className="px-4 pb-3.5 pl-6 space-y-2.5">
          {STAGES.map((label, i) => {
            const done = i < step
            const active = i === step
            return (
              <div key={label} className="flex items-center gap-2.5">
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[9px] font-bold ${
                    done ? 'bg-emerald-soft text-emerald'
                      : active ? 'bg-orange-dim text-orange'
                      : 'bg-bg-dark text-ink-faint'
                  }`}
                >
                  {done ? '✓' : active ? '' : i + 1}
                  {active && <span className="w-1.5 h-1.5 rounded-full bg-orange animate-pulse" />}
                </span>
                <span className={`text-[12.5px] ${done ? 'text-ink-muted' : active ? 'text-ink' : 'text-ink-faint'}`}>
                  {label}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ── Confidence meter ──────────────────────────────────────────────────────────

function ConfidenceMeter({ score }: { score: number }) {
  const pct = Math.round(Math.max(0, Math.min(1, score)) * 100)
  const accent = pct >= 66 ? '#1f7a5f' : pct >= 40 ? '#e56d24' : '#9a9a93'
  return (
    <div className="flex items-center gap-2">
      <div className="w-16 h-1.5 rounded-full bg-bg-dark overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: accent }} />
      </div>
      <span className="text-[10px] font-semibold tabular-nums" style={{ color: accent }}>{pct}%</span>
    </div>
  )
}

// ── Context card (retrieved chunk) ────────────────────────────────────────────

function ContextCard({
  source, index, loading, onOpen,
}: {
  source: AskResult['sources'][number]
  index: number
  loading: boolean
  onOpen: () => void
}) {
  const type = (source.source_type as SourceType) ?? 'reel'
  const src = SOURCE_TYPE_MAP[type] ?? SOURCE_TYPE_MAP.reel
  return (
    <button
      onClick={onOpen}
      disabled={loading}
      className="group text-left bg-bg-card border border-border hover:border-emerald/40 rounded-2xl shadow-card hover:shadow-card-hover disabled:opacity-60 p-4 transition-all"
    >
      <div className="flex items-center gap-2 mb-2">
        <span className="text-[10px] font-bold tabular-nums text-ink-faint">{String(index + 1).padStart(2, '0')}</span>
        <Chip accent={SOURCE_ACCENT[type]}>{src.label}</Chip>
        <div className="ml-auto"><ConfidenceMeter score={source.score} /></div>
      </div>
      <div className="flex items-start gap-2.5">
        <Avatar seed={source.title} label={src.icon} size={28} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-ink group-hover:text-emerald transition-colors line-clamp-1">
            {source.title}
          </p>
          <p className="text-[11.5px] text-ink-muted mt-1 line-clamp-2 leading-relaxed">{source.content}</p>
        </div>
        <ArrowRight className="w-3.5 h-3.5 text-ink-faint group-hover:text-emerald shrink-0 mt-0.5 transition-colors" />
      </div>
    </button>
  )
}

// ── Answer ────────────────────────────────────────────────────────────────────

function Answer({
  result, followUps, onFollowUp, onOpenSource, loadingReelId,
}: {
  result: AskResult
  followUps: string[]
  onFollowUp: (q: string) => void
  onOpenSource: (id: string) => void
  loadingReelId: string | null
}) {
  const confidence = Math.min(1, result.chunks_used / 6)
  return (
    <div className="space-y-6 animate-fade-up">
      {/* Answer card */}
      <div className="bg-bg-card border border-border rounded-2xl shadow-card overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-3 border-b border-border">
          <span
            className="w-6 h-6 rounded-lg flex items-center justify-center text-white shadow-emerald"
            style={{ background: 'linear-gradient(180deg, #2a9074 0%, #1f7a5f 100%)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </span>
          <span className="text-[13px] font-semibold text-ink">Answer</span>
          <span className="ml-auto flex items-center gap-2">
            <span className="text-[10px] text-ink-subtle uppercase tracking-wide">confidence</span>
            <ConfidenceMeter score={confidence} />
          </span>
        </div>
        <div className="px-5 py-4">
          <div className="md-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answer}</ReactMarkdown>
          </div>
        </div>
        <div className="px-5 py-2.5 border-t border-border bg-bg-alt flex items-center gap-2">
          <Search className="w-3 h-3 text-ink-subtle" />
          <span className="text-[11px] text-ink-subtle">
            Grounded in {result.chunks_used} passage{result.chunks_used !== 1 ? 's' : ''} from your library
          </span>
        </div>
      </div>

      {/* Follow-ups */}
      {followUps.length > 0 && (
        <div>
          <SectionLabel n={1}>Follow-ups</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {followUps.map((q) => (
              <button
                key={q}
                onClick={() => onFollowUp(q)}
                className="flex items-center gap-1.5 text-[12.5px] text-ink-body bg-bg-card border border-border hover:border-emerald/40 hover:text-emerald rounded-pill px-3.5 py-1.5 shadow-sm transition-all"
              >
                {q}
                <ArrowRight className="w-3 h-3" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Context cards */}
      {result.sources.length > 0 && (
        <div>
          <SectionLabel n={2}>Sources · {result.sources.length}</SectionLabel>
          <div className="grid sm:grid-cols-2 gap-3">
            {result.sources.map((src, i) => (
              <ContextCard
                key={`${src.reel_id}-${i}`}
                source={src}
                index={i}
                loading={loadingReelId === src.reel_id}
                onOpen={() => onOpenSource(src.reel_id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Follow-up suggestions (heuristic, no model call) ──────────────────────────

function buildFollowUps(result: AskResult): string[] {
  const out = ['Summarise the key takeaways', 'What are the common themes?']
  const firstTitle = result.sources[0]?.title
  if (firstTitle) out.push(`Tell me more about "${firstTitle.slice(0, 40)}${firstTitle.length > 40 ? '…' : ''}"`)
  return out.slice(0, 3)
}

// ── Page ──────────────────────────────────────────────────────────────────────

const EXAMPLES = [
  'How do I sharpen a chisel?',
  'Summarise what I saved about zone 2 cardio',
  'What recipes use miso?',
]

export function Ask() {
  const [question, setQuestion] = useState('')
  const [category, setCategory] = useState<number | undefined>()
  const [result, setResult] = useState<AskResult | null>(null)
  const [asked, setAsked] = useState('')
  const [selectedReel, setSelectedReel] = useState<Reel | null>(null)
  const [loadingReelId, setLoadingReelId] = useState<string | null>(null)

  const { mutate, isPending, error } = useMutation({
    mutationFn: (q: string) => askQuestion(q.trim(), category),
    onSuccess: (data) => setResult(data),
  })

  function submit(q: string) {
    const trimmed = q.trim()
    if (!trimmed) return
    setResult(null)
    setAsked(trimmed)
    setQuestion(trimmed)
    mutate(trimmed)
  }

  async function openSource(reelId: string) {
    setLoadingReelId(reelId)
    try {
      setSelectedReel(await getReel(reelId))
    } finally {
      setLoadingReelId(null)
    }
  }

  return (
    <>
      <div className="max-w-reading mx-auto w-full px-5 sm:px-8 py-8">
        {/* Header */}
        <div className="mb-6">
          <h2 className="text-2xl font-semibold text-ink tracking-tight">Ask your library</h2>
          <p className="text-ink-muted text-sm mt-1">
            Natural-language answers grounded in everything you've saved.
          </p>
        </div>

        {/* Prompt bar */}
        <div className="bg-bg-card border border-border rounded-2xl shadow-card focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15 transition-all">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask anything about your saved content…"
            rows={2}
            className="w-full bg-transparent px-4 pt-3.5 pb-2 text-sm text-ink placeholder-ink-subtle outline-none resize-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(question) }
            }}
          />
          <div className="flex items-center gap-2 px-3 pb-3">
            <div className="relative">
              <select
                value={category ?? ''}
                onChange={(e) => setCategory(e.target.value ? +e.target.value : undefined)}
                className="appearance-none bg-bg-dark border border-border rounded-pill pl-3 pr-7 py-1.5 text-xs font-medium text-ink-muted outline-none cursor-pointer hover:border-border-lg transition-colors"
              >
                <option value="">All categories</option>
                {Object.entries(CATEGORY_MAP).map(([id, cat]) => (
                  <option key={id} value={id}>{cat.icon} {cat.name}</option>
                ))}
              </select>
              <ChevronDown className="w-3 h-3 text-ink-subtle absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <span className="text-[11px] text-ink-faint hidden sm:inline">Enter to send · Shift+Enter for newline</span>

            <button
              onClick={() => submit(question)}
              disabled={isPending || !question.trim()}
              className="ml-auto btn-primary flex items-center gap-1.5 px-4 py-2 text-sm font-semibold"
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowUp className="w-4 h-4" strokeWidth={2.5} />}
              Ask
            </button>
          </div>
        </div>

        {/* Example prompts */}
        {!result && !isPending && !error && (
          <div className="flex flex-wrap gap-2 mt-4">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => submit(ex)}
                className="text-[12.5px] text-ink-muted bg-bg-card border border-border hover:border-emerald/40 hover:text-emerald rounded-pill px-3.5 py-1.5 shadow-sm transition-all"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {/* Question echo */}
        {asked && (isPending || result) && (
          <div className="flex items-start gap-2.5 mt-8 mb-5">
            <Avatar seed="you" label="Y" size={28} />
            <p className="text-[15px] font-medium text-ink leading-snug pt-0.5">{asked}</p>
          </div>
        )}

        {/* Thinking / answer */}
        <div className="mt-2 space-y-6">
          {isPending && <ThinkingTrace />}

          {error && (
            <div className="bg-status-crit-bg border border-status-crit-border rounded-2xl px-4 py-3 text-status-crit-text text-sm">
              {(error as Error).message}
            </div>
          )}

          {result && !isPending && (
            <Answer
              result={result}
              followUps={buildFollowUps(result)}
              onFollowUp={submit}
              onOpenSource={openSource}
              loadingReelId={loadingReelId}
            />
          )}
        </div>
      </div>

      {selectedReel && (
        <ReelDetail
          reel={selectedReel}
          onClose={() => setSelectedReel(null)}
          onDeleted={() => setSelectedReel(null)}
        />
      )}
    </>
  )
}
