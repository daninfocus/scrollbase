// Shared UI primitives for the light "beautiful-ui" design system.
import type { ReactNode } from 'react'

export type Accent = 'emerald' | 'sky' | 'orange' | 'violet' | 'neutral'

const CHIP_CLASS: Record<Accent, string> = {
  emerald: 'chip-emerald',
  sky:     'chip-sky',
  orange:  'chip-orange',
  violet:  'chip-violet',
  neutral: 'chip-neutral',
}

/** Pastel status / tag chip. */
export function Chip({
  children,
  accent = 'neutral',
  className = '',
}: {
  children: ReactNode
  accent?: Accent
  className?: string
}) {
  return <span className={`chip ${CHIP_CLASS[accent]} ${className}`}>{children}</span>
}

const AVATAR_ACCENTS: { bg: string; fg: string }[] = [
  { bg: '#e4f5ec', fg: '#1f7a5f' },
  { bg: '#e7effe', fg: '#2f6fec' },
  { bg: '#fdeee2', fg: '#b4531a' },
  { bg: '#efeafe', fg: '#7048e8' },
  { bg: '#fce7f0', fg: '#c2255c' },
  { bg: '#e6f6f8', fg: '#0c8599' },
]

function hashIndex(seed: string, mod: number): number {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return Math.abs(h) % mod
}

/** Colourful rounded-square avatar with an initial or emoji — reference signature. */
export function Avatar({
  seed,
  label,
  size = 32,
  className = '',
}: {
  seed: string
  label?: string
  size?: number
  className?: string
}) {
  const a = AVATAR_ACCENTS[hashIndex(seed, AVATAR_ACCENTS.length)]
  const glyph = label ?? seed.trim().charAt(0).toUpperCase() ?? '·'
  return (
    <span
      className={`inline-flex items-center justify-center font-semibold shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        background: a.bg,
        color: a.fg,
        fontSize: Math.round(size * 0.42),
      }}
    >
      {glyph}
    </span>
  )
}

/** Card surface. */
export function Card({
  children,
  className = '',
  hover = false,
}: {
  children: ReactNode
  className?: string
  hover?: boolean
}) {
  return (
    <div
      className={`bg-bg-card border border-border rounded-2xl shadow-card ${
        hover ? 'transition-shadow hover:shadow-card-hover' : ''
      } ${className}`}
    >
      {children}
    </div>
  )
}

/** Numbered section label, e.g. 01 — Sources. */
export function SectionLabel({
  n,
  children,
  className = '',
}: {
  n?: number
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`flex items-center gap-2 mb-3 ${className}`}>
      {n != null && (
        <span className="text-[10px] font-bold tabular-nums text-emerald tracking-wider">
          {String(n).padStart(2, '0')}
        </span>
      )}
      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
        {children}
      </span>
      <span className="flex-1 h-px bg-border" />
    </div>
  )
}

/** Insight / KPI tile. */
export function StatTile({
  label,
  value,
  accent = 'emerald',
  hint,
}: {
  label: string
  value: ReactNode
  accent?: Accent
  hint?: ReactNode
}) {
  const dot: Record<Accent, string> = {
    emerald: '#1f7a5f',
    sky:     '#2f6fec',
    orange:  '#e56d24',
    violet:  '#7048e8',
    neutral: '#9a9a93',
  }
  return (
    <div className="bg-bg-card border border-border rounded-2xl shadow-card px-4 py-3.5">
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className="w-1.5 h-1.5 rounded-full" style={{ background: dot[accent] }} />
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">{label}</span>
      </div>
      <div className="text-[26px] font-semibold text-ink tabular-nums leading-none">{value}</div>
      {hint && <div className="text-[11px] text-ink-subtle mt-1.5">{hint}</div>}
    </div>
  )
}
