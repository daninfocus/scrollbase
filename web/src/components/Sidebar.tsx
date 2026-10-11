import { BookOpen, LayoutGrid, Plus, Settings, Sparkles } from 'lucide-react'

export type Tab = 'browse' | 'ask' | 'knowledge'

const NAV: { key: Tab; label: string; icon: typeof LayoutGrid }[] = [
  { key: 'browse',    label: 'Library', icon: LayoutGrid },
  { key: 'ask',       label: 'Ask',     icon: Sparkles },
  { key: 'knowledge', label: 'Wiki',    icon: BookOpen },
]

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span
        className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-bold text-sm shadow-emerald"
        style={{ background: 'linear-gradient(180deg, #2a9074 0%, #1f7a5f 100%)' }}
      >
        s
      </span>
      <span className="text-[15px] font-semibold text-ink tracking-tight">scrollbase</span>
    </div>
  )
}

function NavList({
  tab,
  setTab,
  processing,
  orientation = 'vertical',
}: {
  tab: Tab
  setTab: (t: Tab) => void
  processing: number
  orientation?: 'vertical' | 'horizontal'
}) {
  return (
    <nav className={orientation === 'vertical' ? 'flex flex-col gap-0.5' : 'flex items-center gap-1'}>
      {NAV.map(({ key, label, icon: Icon }) => {
        const active = tab === key
        return (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active
                ? 'bg-emerald-soft text-emerald'
                : 'text-ink-muted hover:text-ink hover:bg-bg-dark'
            }`}
          >
            {active && orientation === 'vertical' && (
              <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-emerald" />
            )}
            <Icon className="w-4 h-4 shrink-0" strokeWidth={2} />
            {label}
            {key === 'ask' && processing > 0 && (
              <span className="ml-auto chip chip-orange !px-1.5 !py-0 text-[10px]">{processing}</span>
            )}
          </button>
        )
      })}
    </nav>
  )
}

/** Desktop left rail. */
export function Sidebar({
  tab,
  setTab,
  processing,
  onAdd,
  onSettings,
}: {
  tab: Tab
  setTab: (t: Tab) => void
  processing: number
  onAdd: () => void
  onSettings: () => void
}) {
  return (
    <aside className="hidden lg:flex flex-col w-sidebar shrink-0 h-screen sticky top-0 bg-bg-card border-r border-border px-3.5 py-5">
      <div className="px-2 mb-6">
        <Logo />
      </div>

      <div className="px-2 mb-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-faint">Workspace</p>
      </div>
      <NavList tab={tab} setTab={setTab} processing={processing} />

      <div className="mt-auto flex flex-col gap-2 pt-4">
        {processing > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-orange-dim text-[11px] font-medium text-orange">
            <span className="w-1.5 h-1.5 rounded-full bg-orange animate-pulse" />
            {processing} processing…
          </div>
        )}
        <button
          onClick={onAdd}
          className="btn-primary flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-semibold"
        >
          <Plus className="w-4 h-4" strokeWidth={2.5} />
          Add content
        </button>
        <button
          onClick={onSettings}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:text-ink hover:bg-bg-dark transition-colors"
        >
          <Settings className="w-4 h-4" strokeWidth={2} />
          Settings
        </button>
      </div>
    </aside>
  )
}

/** Mobile top bar (shown below lg). */
export function MobileBar({
  tab,
  setTab,
  processing,
  onAdd,
  onSettings,
}: {
  tab: Tab
  setTab: (t: Tab) => void
  processing: number
  onAdd: () => void
  onSettings: () => void
}) {
  return (
    <header className="lg:hidden sticky top-0 z-20 bg-bg-card/95 backdrop-blur-nav border-b border-border">
      <div className="flex items-center gap-3 px-4 py-2.5">
        <Logo />
        <div className="flex-1" />
        <button onClick={onSettings} className="p-1.5 text-ink-muted hover:text-ink transition-colors" title="Settings">
          <Settings className="w-4 h-4" />
        </button>
        <button onClick={onAdd} className="btn-primary flex items-center gap-1.5 px-3 py-1.5 text-sm font-semibold">
          <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
          Add
        </button>
      </div>
      <div className="px-4 pb-2 overflow-x-auto scrollbar-hide">
        <NavList tab={tab} setTab={setTab} processing={processing} orientation="horizontal" />
      </div>
    </header>
  )
}
