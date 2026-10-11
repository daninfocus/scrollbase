import { useEffect, useState } from 'react'
import { fetchThumbnailBlob } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Reel, SourceType } from '../types'
import { Chip, type Accent } from './ui'

const SOURCE_ACCENT: Record<SourceType, Accent> = {
  reel: 'violet', youtube: 'orange', article: 'sky', tweet_thread: 'neutral', reddit: 'orange',
}

function useThumbnail(reelId: string, hasThumbnail: boolean): string | null {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!hasThumbnail) return
    let blobUrl: string | null = null
    let cancelled = false
    fetchThumbnailBlob(reelId).then(url => {
      if (!cancelled) { blobUrl = url; setSrc(url) }
    })
    return () => { cancelled = true; if (blobUrl) URL.revokeObjectURL(blobUrl) }
  }, [reelId, hasThumbnail])
  return src
}

function formatDuration(s: number | null): string {
  if (!s) return ''
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function aspectClass(sourceType: string): string {
  return !sourceType || sourceType === 'reel' ? 'aspect-[9/16]' : 'aspect-[16/9]'
}

export function ReelCard({ reel, onClick }: { reel: Reel; onClick: () => void }) {
  const cat = reel.category_id ? CATEGORY_MAP[reel.category_id] : null
  const processing = !reel.processed_at
  const effectiveType = (reel.source_type ?? 'reel') as SourceType
  const src = SOURCE_TYPE_MAP[effectiveType] ?? SOURCE_TYPE_MAP.reel
  const thumbSrc = useThumbnail(reel.id, !!reel.thumbnail_path)

  return (
    <button
      onClick={onClick}
      className="group text-left bg-bg-card border border-border rounded-2xl shadow-card hover:shadow-card-hover hover:-translate-y-0.5 transition-all duration-200 overflow-hidden w-full flex flex-col"
    >
      {/* Thumbnail */}
      <div className={`${aspectClass(effectiveType)} bg-bg-dark relative overflow-hidden`}>
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={reel.title ?? 'Content'}
            className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-2xl bg-bg-dark">
            {cat?.icon ?? src.icon}
          </div>
        )}

        {effectiveType !== 'reel' && (
          <span className="absolute top-2 left-2">
            <Chip accent={SOURCE_ACCENT[effectiveType]} className="!bg-bg-card/90 backdrop-blur-badge shadow-sm">
              {src.icon} {src.label}
            </Chip>
          </span>
        )}

        {reel.duration_seconds && (
          <span className="absolute bottom-2 right-2 bg-bg-card/90 text-ink text-[10px] font-semibold px-2 py-0.5 rounded-pill tabular-nums backdrop-blur-badge shadow-sm">
            {formatDuration(reel.duration_seconds)}
          </span>
        )}

        {reel.word_count && !reel.duration_seconds && (
          <span className="absolute bottom-2 right-2 bg-bg-card/90 text-ink-muted text-[10px] px-2 py-0.5 rounded-pill tabular-nums backdrop-blur-badge shadow-sm">
            {reel.word_count.toLocaleString()}w
          </span>
        )}

        {processing && (
          <div className="absolute inset-0 bg-bg-card/70 backdrop-blur-badge flex flex-col items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-emerald border-t-transparent rounded-full animate-spin" />
            <span className="text-[10px] font-medium text-ink-muted">processing</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3 space-y-1.5 flex-1">
        <p className="text-sm text-ink font-medium line-clamp-2 leading-snug">
          {reel.title ?? reel.url ?? 'Untitled'}
        </p>

        {reel.author && <p className="text-xs text-ink-subtle truncate">{reel.author}</p>}

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          {cat && <Chip accent="emerald">{cat.name}</Chip>}
          {reel.tags.slice(0, 2).map((tag) => (
            <Chip key={tag} accent="neutral">{tag}</Chip>
          ))}
          {reel.tags.length > 2 && (
            <span className="text-[10px] text-ink-faint">+{reel.tags.length - 2}</span>
          )}
        </div>
      </div>
    </button>
  )
}
