import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  X, ExternalLink, RefreshCw, Trash2, ChevronDown, ChevronUp, Pencil, Check,
} from 'lucide-react'
import { deleteReel, reprocessReel, thumbnailUrl, updateReel } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Entity, Recipe, Reel, SourceType } from '../types'

const ENTITY_ICON: Record<Entity['type'], string> = {
  song:   '🎵',
  artist: '🎤',
  album:  '💿',
  book:   '📖',
  movie:  '🎬',
  person: '👤',
  brand:  '🏷️',
  other:  '🔗',
}

function entityLink(e: Entity): string {
  const q = (s: string) => encodeURIComponent(s.trim())
  switch (e.type) {
    case 'song':
    case 'album':
      return `https://open.spotify.com/search/${q(`${e.name} ${e.artist ?? ''}`)}`
    case 'artist':
      return `https://open.spotify.com/search/${q(e.name)}`
    case 'book':
      return `https://www.google.com/search?q=${q(`${e.name} ${e.author ?? ''} book`)}`
    case 'movie':
      return `https://www.google.com/search?q=${q(`${e.name} movie`)}`
    default:
      return `https://www.google.com/search?q=${q(e.name)}`
  }
}

function RecipeCard({ recipe }: { recipe: Recipe }) {
  return (
    <section className="bg-graphite border border-lead/20 rounded p-4 space-y-4">
      {recipe.name && (
        <h3 className="text-starlight font-medium text-sm">{recipe.name}</h3>
      )}
      {(recipe.servings || recipe.prep_time || recipe.cook_time) && (
        <div className="flex flex-wrap gap-2">
          {recipe.servings && (
            <span className="text-xs bg-midnight-slate text-silver px-3 py-1 rounded-full">🍽️ {recipe.servings}</span>
          )}
          {recipe.prep_time && (
            <span className="text-xs bg-midnight-slate text-silver px-3 py-1 rounded-full">⏱️ Prep {recipe.prep_time}</span>
          )}
          {recipe.cook_time && (
            <span className="text-xs bg-midnight-slate text-silver px-3 py-1 rounded-full">🔥 Cook {recipe.cook_time}</span>
          )}
        </div>
      )}
      {recipe.ingredients?.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-lead uppercase tracking-wider mb-2">Ingredients</p>
          <ul className="space-y-1">
            {recipe.ingredients.map((ing, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-silver">
                <span className="text-lead shrink-0 mt-0.5">·</span>
                {ing}
              </li>
            ))}
          </ul>
        </div>
      )}
      {recipe.steps?.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-lead uppercase tracking-wider mb-2">Method</p>
          <ol className="space-y-2">
            {recipe.steps.map((step, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-silver">
                <span className="shrink-0 w-5 h-5 rounded-full bg-mercury-blue/20 text-mercury-blue text-xs flex items-center justify-center font-medium mt-0.5">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
        </div>
      )}
      {recipe.tips && recipe.tips.length > 0 && (
        <div className="border-t border-lead/20 pt-3">
          <p className="text-[11px] font-medium text-lead uppercase tracking-wider mb-2">Tips</p>
          <ul className="space-y-1">
            {recipe.tips.map((tip, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-silver italic">
                <span className="shrink-0 mt-0.5">💡</span>
                {tip}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function entityLabel(e: Entity): string {
  const parts = [e.name]
  if (e.artist) parts.push(`by ${e.artist}`)
  if (e.author) parts.push(`by ${e.author}`)
  if (e.year)   parts.push(`(${e.year})`)
  if (e.aka)    parts.push(`aka ${e.aka}`)
  return parts.join(' ')
}

export function ReelDetail({
  reel,
  onClose,
  onDeleted,
}: {
  reel: Reel
  onClose: () => void
  onDeleted: () => void
}) {
  const [showTranscript, setShowTranscript] = useState(false)
  const [showOcr, setShowOcr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState(reel.notes ?? '')
  const [notesSaved, setNotesSaved] = useState(false)
  const [editingUrl, setEditingUrl] = useState(false)
  const [urlDraft, setUrlDraft] = useState(reel.url ?? '')
  const [currentUrl, setCurrentUrl] = useState(reel.url ?? '')
  const qc = useQueryClient()
  const cat = reel.category_id ? CATEGORY_MAP[reel.category_id] : null
  const effectiveType = ((reel.source_type ?? 'reel') || 'reel') as SourceType
  const src = SOURCE_TYPE_MAP[effectiveType] ?? SOURCE_TYPE_MAP.reel

  const saveNotes = useCallback(async (value: string) => {
    await updateReel(reel.id, { notes: value })
    qc.invalidateQueries({ queryKey: ['reels'] })
    setNotesSaved(true)
    setTimeout(() => setNotesSaved(false), 2000)
  }, [reel.id, qc])

  const saveUrl = useCallback(async () => {
    const trimmed = urlDraft.trim()
    if (!trimmed || trimmed === currentUrl) { setEditingUrl(false); return }
    await updateReel(reel.id, { url: trimmed })
    setCurrentUrl(trimmed)
    setEditingUrl(false)
    qc.invalidateQueries({ queryKey: ['reels'] })
  }, [reel.id, urlDraft, currentUrl, qc])

  async function handleReprocess() {
    setBusy(true)
    try {
      await reprocessReel(reel.id)
      qc.invalidateQueries({ queryKey: ['reels'] })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this item? This cannot be undone.')) return
    setBusy(true)
    try {
      await deleteReel(reel.id)
      qc.invalidateQueries({ queryKey: ['reels'] })
      onDeleted()
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-20 transition-opacity" onClick={onClose} />

      <aside className="fixed right-0 top-0 h-full w-full max-w-lg bg-midnight-slate border-l border-lead/20 z-30 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-lead/15 shrink-0">
          <h2 className="text-starlight font-medium text-sm truncate pr-4">
            {reel.title ?? 'Untitled'}
          </h2>
          <button onClick={onClose} className="text-lead hover:text-starlight transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Thumbnail */}
          {reel.thumbnail_path && (
            <img
              src={thumbnailUrl(reel.id)}
              alt={reel.title ?? 'Reel'}
              className="w-full max-h-64 object-cover"
            />
          )}

          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-2">
            {effectiveType !== 'reel' && (
              <span
                className="flex items-center gap-1 text-xs px-3 py-1 rounded-full text-white font-medium"
                style={{ backgroundColor: src.colour }}
              >
                {src.icon} {src.label}
              </span>
            )}
            {cat && (
              <span
                className="flex items-center gap-1 text-xs px-3 py-1 rounded-full text-white font-medium"
                style={{ backgroundColor: cat.colour }}
              >
                {cat.icon} {cat.name}
              </span>
            )}
            {reel.author && (
              <span className="text-xs bg-graphite text-silver px-3 py-1 rounded-full">
                {reel.author}
              </span>
            )}
            {reel.published_at && (
              <span className="text-xs text-lead">
                {new Date(reel.published_at).toLocaleDateString()}
              </span>
            )}
            {reel.language && (
              <span className="text-xs bg-graphite text-silver px-3 py-1 rounded-full uppercase tracking-wide">
                {reel.language}
              </span>
            )}
            <div className="flex items-center gap-1 ml-auto">
              {editingUrl ? (
                <>
                  <input
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') saveUrl(); if (e.key === 'Escape') setEditingUrl(false) }}
                    className="text-xs bg-graphite border border-mercury-blue/50 rounded-full px-3 py-1 text-starlight outline-none w-48"
                    autoFocus
                  />
                  <button onClick={saveUrl} className="text-mercury-blue hover:text-ghost-blue">
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </>
              ) : (
                <>
                  {currentUrl && (
                    <a
                      href={currentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1 text-xs text-mercury-blue hover:text-ghost-blue transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" /> Source
                    </a>
                  )}
                  <button
                    onClick={() => { setUrlDraft(currentUrl); setEditingUrl(true) }}
                    className="text-lead hover:text-silver ml-1 transition-colors"
                    title="Edit source URL"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Tags */}
          {reel.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {reel.tags.map((tag) => (
                <span key={tag} className="text-xs text-silver bg-graphite border border-lead/20 px-3 py-1 rounded-full">
                  {tag}
                </span>
              ))}
            </div>
          )}

          {/* Summary */}
          {reel.summary && (
            <section>
              <h3 className="text-[11px] font-medium text-lead uppercase tracking-wider mb-2">Summary</h3>
              <p className="text-sm text-silver leading-relaxed">{reel.summary}</p>
            </section>
          )}

          {/* Recipe */}
          {reel.recipe && <RecipeCard recipe={reel.recipe} />}

          {/* Entities */}
          {reel.entities.length > 0 && (
            <section>
              <h3 className="text-[11px] font-medium text-lead uppercase tracking-wider mb-2">Mentioned</h3>
              <div className="space-y-1.5">
                {reel.entities.map((e, i) => (
                  <a
                    key={i}
                    href={entityLink(e)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2.5 text-sm text-silver hover:text-starlight bg-graphite hover:bg-[#2d2d3e] border border-lead/20 hover:border-lead/40 px-3 py-2 rounded transition-colors group"
                  >
                    <span className="text-base shrink-0">{ENTITY_ICON[e.type] ?? '🔗'}</span>
                    <span className="flex-1 truncate">{entityLabel(e)}</span>
                    <ExternalLink className="w-3 h-3 text-lead group-hover:text-silver shrink-0" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* Notes */}
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[11px] font-medium text-lead uppercase tracking-wider">Notes</h3>
              {notesSaved && <span className="text-xs text-mercury-blue">Saved</span>}
            </div>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={(e) => saveNotes(e.target.value)}
              placeholder="Add a personal note…"
              rows={3}
              className="w-full bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded px-3 py-2.5 text-sm text-silver placeholder-lead outline-none transition-colors resize-none"
            />
          </section>

          {/* Transcript / body */}
          {reel.transcript && (
            <section>
              <button
                onClick={() => setShowTranscript((v) => !v)}
                className="flex items-center justify-between w-full text-[11px] font-medium text-lead hover:text-starlight uppercase tracking-wider transition-colors"
              >
                {effectiveType === 'youtube' ? 'Transcript'
                  : effectiveType === 'article' ? 'Article body'
                  : effectiveType === 'tweet_thread' ? 'Thread'
                  : effectiveType === 'reddit' ? 'Post & comments'
                  : 'Transcript'}
                {showTranscript ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showTranscript && (
                <>
                  {effectiveType === 'youtube' && Array.isArray((reel.metadata as Record<string, unknown>)?.chapters) && (
                    <div className="mt-2 mb-2 flex flex-col gap-1">
                      {((reel.metadata as Record<string, unknown>).chapters as Array<{ title: string; start_time: number }>).map((ch, i) => (
                        <span key={i} className="text-xs text-mercury-blue">
                          {Math.floor(ch.start_time / 60)}:{String(ch.start_time % 60).padStart(2, '0')} — {ch.title}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-2 text-sm text-silver leading-relaxed bg-graphite rounded p-3 max-h-52 overflow-y-auto whitespace-pre-wrap">
                    {reel.transcript}
                  </div>
                </>
              )}
            </section>
          )}

          {/* OCR */}
          {reel.ocr_text && (
            <section>
              <button
                onClick={() => setShowOcr((v) => !v)}
                className="flex items-center justify-between w-full text-[11px] font-medium text-lead hover:text-starlight uppercase tracking-wider transition-colors"
              >
                On-screen text (OCR)
                {showOcr ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showOcr && (
                <pre className="mt-2 text-xs text-silver bg-graphite rounded p-3 max-h-52 overflow-y-auto whitespace-pre-wrap font-mono">
                  {reel.ocr_text}
                </pre>
              )}
            </section>
          )}
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2 px-6 py-4 border-t border-lead/15 shrink-0">
          <button
            onClick={handleReprocess}
            disabled={busy}
            className="flex items-center gap-2 text-sm text-silver hover:text-starlight bg-graphite hover:bg-[#2d2d3e] px-4 py-2 rounded-pill transition-colors disabled:opacity-50 border border-lead/20"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Reprocess
          </button>
          <button
            onClick={handleDelete}
            disabled={busy}
            className="flex items-center gap-2 text-sm text-red-400 hover:text-red-300 bg-graphite hover:bg-red-900/20 px-4 py-2 rounded-pill transition-colors disabled:opacity-50 ml-auto border border-lead/20 hover:border-red-900/40"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </aside>
    </>
  )
}
