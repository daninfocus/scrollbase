import { useEffect, useState } from 'react'
import { fetchThumbnailBlob } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Reel, SourceType } from '../types'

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
      className="group text-left bg-bg-card border border-border hover:border-border-md transition-all duration-150 overflow-hidden w-full flex flex-col"
    >
      {/* Thumbnail */}
      <div className={`${aspectClass(effectiveType)} bg-bg relative overflow-hidden`}>
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={reel.title ?? 'Content'}
            className="w-full h-full object-cover object-top opacity-90 group-hover:opacity-100 transition-opacity"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-2xl bg-bg">
            {cat?.icon ?? src.icon}
          </div>
        )}

        {/* Source badge */}
        {effectiveType !== 'reel' && (
          <span
            className="absolute top-2 left-2 text-[10px] font-medium text-white px-2 py-0.5 rounded-full"
            style={{ backgroundColor: src.colour }}
          >
            {src.label}
          </span>
        )}

        {/* Duration */}
        {reel.duration_seconds && (
          <span className="absolute bottom-2 right-2 bg-bg/80 text-ink text-[10px] font-medium px-2 py-0.5 rounded-full tabular-nums backdrop-blur-sm">
            {formatDuration(reel.duration_seconds)}
          </span>
        )}

        {/* Word count */}
        {reel.word_count && !reel.duration_seconds && (
          <span className="absolute bottom-2 right-2 bg-bg/80 text-ink-subtle text-[10px] px-2 py-0.5 rounded-full tabular-nums backdrop-blur-sm">
            {reel.word_count.toLocaleString()}w
          </span>
        )}

        {/* Processing overlay */}
        {processing && (
          <div className="absolute inset-0 bg-bg/70 flex flex-col items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-orange border-t-transparent rounded-full animate-spin" />
            <span className="text-[10px] text-ink-muted">processing</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3 space-y-1.5 flex-1">
        <p className="text-sm text-ink font-medium line-clamp-2 leading-snug">
          {reel.title ?? reel.url ?? 'Untitled'}
        </p>

        {reel.author && (
          <p className="text-xs text-ink-subtle truncate">{reel.author}</p>
        )}

        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
          {cat && (
            <span
              className="text-[10px] font-medium px-2 py-0.5 text-white rounded-full"
              style={{ backgroundColor: cat.colour }}
            >
              {cat.name}
            </span>
          )}
          {reel.tags.slice(0, 2).map((tag) => (
            <span key={tag} className="text-[10px] text-ink-subtle border border-border px-2 py-0.5 rounded-full">
              {tag}
            </span>
          ))}
          {reel.tags.length > 2 && (
            <span className="text-[10px] text-ink-faint">+{reel.tags.length - 2}</span>
          )}
        </div>
      </div>
    </button>
  )
}
