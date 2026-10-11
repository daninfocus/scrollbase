import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Reel, SourceType } from '../types'
import { Avatar, Chip, type Accent } from './ui'

const SOURCE_ACCENT: Record<SourceType, Accent> = {
  reel:         'violet',
  youtube:      'orange',
  article:      'sky',
  tweet_thread: 'neutral',
  reddit:       'orange',
}

function relativeDate(iso: string): string {
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 86_400_000
  if (diff < 1) return 'Today'
  if (diff < 2) return 'Yesterday'
  if (diff < 7) return `${Math.floor(diff)}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Records / filter table view over saved items (reference "Records Table"). */
export function ReelTable({ reels, onSelect }: { reels: Reel[]; onSelect: (r: Reel) => void }) {
  return (
    <div className="bg-bg-card border border-border rounded-2xl shadow-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[720px]">
          <thead>
            <tr className="border-b border-border">
              {['Item', 'Type', 'Category', 'Tags', 'Added'].map((h) => (
                <th
                  key={h}
                  className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle px-4 py-2.5"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reels.map((reel) => {
              const type = (reel.source_type ?? 'reel') as SourceType
              const src = SOURCE_TYPE_MAP[type] ?? SOURCE_TYPE_MAP.reel
              const cat = reel.category_id ? CATEGORY_MAP[reel.category_id] : null
              const processing = !reel.processed_at
              return (
                <tr
                  key={reel.id}
                  onClick={() => onSelect(reel)}
                  className="border-b border-border last:border-0 hover:bg-bg-dark/60 cursor-pointer transition-colors"
                >
                  {/* Item */}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar seed={reel.title ?? reel.id} label={cat?.icon ?? src.icon} size={30} />
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-ink truncate max-w-[280px]">
                          {reel.title ?? reel.url ?? 'Untitled'}
                        </p>
                        {reel.author && (
                          <p className="text-[11px] text-ink-subtle truncate max-w-[280px]">{reel.author}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  {/* Type */}
                  <td className="px-4 py-2.5">
                    {processing ? (
                      <Chip accent="orange">
                        <span className="w-1.5 h-1.5 rounded-full bg-orange animate-pulse" />
                        Processing
                      </Chip>
                    ) : (
                      <Chip accent={SOURCE_ACCENT[type]}>{src.label}</Chip>
                    )}
                  </td>
                  {/* Category */}
                  <td className="px-4 py-2.5">
                    {cat ? <Chip accent="emerald">{cat.name}</Chip> : <span className="text-ink-faint text-xs">—</span>}
                  </td>
                  {/* Tags */}
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-1 flex-wrap max-w-[240px]">
                      {reel.tags.slice(0, 3).map((t) => (
                        <Chip key={t} accent="neutral">{t}</Chip>
                      ))}
                      {reel.tags.length > 3 && (
                        <span className="text-[11px] text-ink-faint">+{reel.tags.length - 3}</span>
                      )}
                      {reel.tags.length === 0 && <span className="text-ink-faint text-xs">—</span>}
                    </div>
                  </td>
                  {/* Added */}
                  <td className="px-4 py-2.5 whitespace-nowrap text-[12px] text-ink-muted tabular-nums">
                    {relativeDate(reel.created_at)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
