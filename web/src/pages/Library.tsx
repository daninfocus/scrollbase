import { useCallback, useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Plus, Search, Settings } from 'lucide-react'
import { fetchReels, searchReels } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Reel, SourceType } from '../types'
import { ReelCard } from '../components/ReelCard'
import { ReelDetail } from '../components/ReelDetail'
import { IngestModal } from '../components/IngestModal'
import { SettingsModal } from '../components/SettingsModal'
import { ProcessingBadge } from '../components/ProcessingBadge'
import { Ask } from './Ask'
import { Knowledge } from './Knowledge'

const PAGE_SIZE = 40
type Tab = 'browse' | 'ask' | 'knowledge'

function isPortrait(r: Reel) {
  return !r.source_type || r.source_type === 'reel'
}

export function Library() {
  const [tab, setTab] = useState<Tab>('browse')
  const [selected, setSelected] = useState<Reel | null>(null)
  const [showIngest, setShowIngest] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<number | null>(null)
  const [activeSource, setActiveSource] = useState<SourceType | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => () => clearTimeout(debounceRef.current), [])

  const handleSearch = useCallback((value: string) => {
    setQuery(value)
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedQuery(value), 400)
  }, [])

  const {
    data: infiniteData,
    isLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ['reels', activeSource],
    queryFn: ({ pageParam = 0 }) =>
      fetchReels(pageParam as number, PAGE_SIZE, activeSource ?? undefined),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, p) => sum + p.reels.length, 0)
      return loaded < lastPage.total ? loaded : undefined
    },
    initialPageParam: 0,
    refetchInterval: 8_000,
  })

  const { data: searchData } = useQuery({
    queryKey: ['search', debouncedQuery],
    queryFn: () => searchReels(debouncedQuery),
    enabled: debouncedQuery.length >= 2,
  })

  const total = infiniteData?.pages[0]?.total ?? 0
  const allReels = infiniteData?.pages.flatMap((p) => p.reels) ?? []
  const reels: Reel[] = debouncedQuery.length >= 2 ? (searchData ?? []) : allReels
  const filtered = activeCategory ? reels.filter((r) => r.category_id === activeCategory) : reels

  const portraitItems = filtered.filter(isPortrait)
  const landscapeItems = filtered.filter((r) => !isPortrait(r))
  const mixedMode = !activeSource && landscapeItems.length > 0 && portraitItems.length > 0

  return (
    <div className="min-h-screen bg-bg text-ink">
      {/* ── Header ── */}
      <header className="sticky top-0 z-10 bg-bg-card backdrop-blur-nav border-b border-border">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-3 flex items-center gap-4">
          {/* Logo */}
          <h1 className="font-display text-base font-light shrink-0 text-ink tracking-tight">
            scrollbase
          </h1>

          {/* Search */}
          {tab === 'browse' && (
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-subtle pointer-events-none" />
              <input
                value={query}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search…"
                className="w-full bg-bg-dark border border-border focus:border-orange/60 rounded-pill pl-9 pr-4 py-2 text-sm text-ink placeholder-ink-subtle outline-none transition-colors"
              />
            </div>
          )}

          <div className="flex-1" />

          {/* Tab nav — pill group */}
          <nav className="rounded-full p-0.5 flex items-center gap-0 shrink-0" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
            {(['browse', 'ask', 'knowledge'] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`px-4 py-1.5 text-sm transition-all duration-150 font-medium ${
                  tab === t ? 'pill-orange' : 'rounded-full text-white/40 hover:text-white/70'
                }`}
              >
                {t === 'browse' ? 'Library' : t === 'ask' ? 'Ask' : 'Wiki'}
              </button>
            ))}
          </nav>

          <ProcessingBadge />

          <button
            onClick={() => setShowSettings(true)}
            className="shrink-0 text-ink-subtle hover:text-ink transition-colors p-1.5"
            title="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            onClick={() => setShowIngest(true)}
            className="pill-orange shrink-0 flex items-center gap-2 px-4 py-2 text-sm font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add</span>
          </button>
        </div>
      </header>

      {/* ── Browse filters ── */}
      {tab === 'browse' && (
        <div className="border-b border-border bg-bg">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 py-2.5 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
            <FilterPill
              active={activeSource === null && activeCategory === null}
              onClick={() => { setActiveSource(null); setActiveCategory(null) }}
              label={`All${total ? ` (${total})` : ''}`}
            />

            <div className="w-px h-3 bg-white/10 mx-1 shrink-0" />

            {(Object.entries(SOURCE_TYPE_MAP) as [SourceType, (typeof SOURCE_TYPE_MAP)[SourceType]][]).map(
              ([key, src]) => (
                <FilterPill
                  key={key}
                  active={activeSource === key}
                  onClick={() => { setActiveSource(activeSource === key ? null : key); setActiveCategory(null) }}
                  label={`${src.icon} ${src.label}`}
                />
              ),
            )}

            <div className="w-px h-3 bg-white/10 mx-1 shrink-0" />

            {Object.entries(CATEGORY_MAP).map(([id, cat]) => (
              <FilterPill
                key={id}
                active={activeCategory === +id}
                onClick={() => { setActiveCategory(activeCategory === +id ? null : +id); setActiveSource(null) }}
                label={`${cat.icon} ${cat.name}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── Tab content ── */}
      {tab === 'ask' ? (
        <Ask />
      ) : tab === 'knowledge' ? (
        <Knowledge />
      ) : (
        <main className="max-w-7xl mx-auto px-5 sm:px-8 py-8">
          {isLoading ? (
            <LoadingSkeleton />
          ) : filtered.length === 0 ? (
            <EmptyState searching={debouncedQuery.length >= 2} onAdd={() => setShowIngest(true)} />
          ) : (
            <div className="space-y-10">
              {(mixedMode ? landscapeItems : activeSource && activeSource !== 'reel' ? filtered : []).length > 0 && (
                <section>
                  {mixedMode && <SectionLabel>Articles &amp; Videos</SectionLabel>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {(mixedMode ? landscapeItems : filtered).map((reel) => (
                      <ReelCard key={reel.id} reel={reel} onClick={() => setSelected(reel)} />
                    ))}
                  </div>
                </section>
              )}

              {(mixedMode ? portraitItems : activeSource === 'reel' || !activeSource ? filtered : []).length > 0 && (
                <section>
                  {mixedMode && <SectionLabel>Reels</SectionLabel>}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                    {(mixedMode ? portraitItems : filtered).map((reel) => (
                      <ReelCard key={reel.id} reel={reel} onClick={() => setSelected(reel)} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {hasNextPage && !debouncedQuery && (
            <div className="mt-12 flex flex-col items-center gap-3">
              <button
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="px-6 py-2.5 bg-bg-dark hover:bg-bg-card disabled:opacity-40 text-ink-muted text-sm rounded-pill border border-border hover:border-border-md transition-colors"
              >
                {isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
              <p className="text-xs text-ink-subtle">
                {allReels.length} / {total}
              </p>
            </div>
          )}
        </main>
      )}

      {selected && (
        <ReelDetail reel={selected} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} />
      )}
      {showIngest && <IngestModal onClose={() => setShowIngest(false)} />}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}

function FilterPill({ active, onClick, label }: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 px-3 py-1 text-xs transition-all duration-150 ${
        active
          ? 'pill-orange font-medium'
          : 'rounded-full border border-white/10 text-white/50 bg-white/4 hover:border-white/18 hover:text-white/75 hover:bg-white/6'
      }`}
    >
      {label}
    </button>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-medium text-orange mb-4 flex items-center gap-2">
      <span className="inline-block w-3 h-px bg-orange opacity-60" />
      {children}
    </h2>
  )
}

function LoadingSkeleton() {
  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="bg-bg-card border border-border animate-pulse">
            <div className="aspect-[16/9] bg-bg-dark" />
            <div className="p-3 space-y-2">
              <div className="h-3 bg-bg-dark rounded-full w-3/4" />
              <div className="h-3 bg-bg-dark rounded-full w-1/2" />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
        {Array.from({ length: 10 }).map((_, i) => (
          <div key={i} className="bg-bg-card border border-border animate-pulse">
            <div className="aspect-[9/16] bg-bg-dark" />
            <div className="p-3 space-y-2">
              <div className="h-3 bg-bg-dark rounded-full w-3/4" />
              <div className="h-3 bg-bg-dark rounded-full w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function EmptyState({ searching, onAdd }: { searching: boolean; onAdd: () => void }) {
  return (
    <div className="text-center py-32 border border-dashed border-border rounded">
      <p className="text-ink-subtle text-sm mb-5">
        {searching ? 'No results found' : 'Your library is empty'}
      </p>
      {!searching && (
        <button
          onClick={onAdd}
          className="text-sm font-medium text-white bg-orange hover:bg-orange-light px-6 py-2.5 rounded-pill transition-colors"
        >
          Add your first content
        </button>
      )}
    </div>
  )
}
