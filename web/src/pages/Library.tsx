import { useCallback, useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { LayoutGrid, Rows3, Search } from 'lucide-react'
import { fetchReels, getJobStats, searchReels } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { Reel, SourceType } from '../types'
import { ReelCard } from '../components/ReelCard'
import { ReelDetail } from '../components/ReelDetail'
import { ReelTable } from '../components/ReelTable'
import { IngestModal } from '../components/IngestModal'
import { SettingsModal } from '../components/SettingsModal'
import { Sidebar, MobileBar, type Tab } from '../components/Sidebar'
import { StatTile } from '../components/ui'
import { Ask } from './Ask'
import { Knowledge } from './Knowledge'

const PAGE_SIZE = 40
type View = 'grid' | 'table'

function isPortrait(r: Reel) {
  return !r.source_type || r.source_type === 'reel'
}

export function Library() {
  const [tab, setTab] = useState<Tab>('browse')
  const [view, setView] = useState<View>('grid')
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

  const { data: jobStats } = useQuery({
    queryKey: ['job-stats'],
    queryFn: getJobStats,
    refetchInterval: 4_000,
  })

  const total = infiniteData?.pages[0]?.total ?? 0
  const allReels = infiniteData?.pages.flatMap((p) => p.reels) ?? []
  const searching = debouncedQuery.length >= 2
  const reels: Reel[] = searching ? (searchData ?? []) : allReels
  const filtered = activeCategory ? reels.filter((r) => r.category_id === activeCategory) : reels

  const processing = (jobStats?.pending ?? 0) + (jobStats?.processing ?? 0)
  const distinctSources = new Set(allReels.map((r) => r.source_type ?? 'reel')).size

  const portraitItems = filtered.filter(isPortrait)
  const landscapeItems = filtered.filter((r) => !isPortrait(r))
  const mixedMode = !activeSource && landscapeItems.length > 0 && portraitItems.length > 0

  return (
    <div className="min-h-screen flex bg-bg text-ink">
      <Sidebar
        tab={tab}
        setTab={setTab}
        processing={processing}
        onAdd={() => setShowIngest(true)}
        onSettings={() => setShowSettings(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <MobileBar
          tab={tab}
          setTab={setTab}
          processing={processing}
          onAdd={() => setShowIngest(true)}
          onSettings={() => setShowSettings(true)}
        />

        {tab === 'ask' ? (
          <Ask />
        ) : tab === 'knowledge' ? (
          <Knowledge />
        ) : (
          <>
            {/* Toolbar */}
            <div className="lg:sticky lg:top-0 z-10 bg-bg/80 backdrop-blur-nav border-b border-border">
              <div className="max-w-content mx-auto w-full px-5 sm:px-8 py-3 flex items-center gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-ink tracking-tight leading-none">Library</h1>
                  <p className="text-[11px] text-ink-subtle mt-1">
                    {total} item{total !== 1 ? 's' : ''} saved
                  </p>
                </div>

                <div className="flex-1" />

                <div className="relative w-full max-w-xs">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-ink-subtle pointer-events-none" />
                  <input
                    value={query}
                    onChange={(e) => handleSearch(e.target.value)}
                    placeholder="Search your library…"
                    className="w-full bg-bg-card border border-border focus:border-emerald focus:ring-2 focus:ring-emerald/15 rounded-lg pl-9 pr-4 py-2 text-sm text-ink placeholder-ink-subtle outline-none transition-all"
                  />
                </div>

                <div className="hidden sm:flex items-center gap-0.5 bg-bg-dark rounded-lg p-0.5 shrink-0">
                  <ViewButton active={view === 'grid'} onClick={() => setView('grid')} title="Grid">
                    <LayoutGrid className="w-4 h-4" />
                  </ViewButton>
                  <ViewButton active={view === 'table'} onClick={() => setView('table')} title="Table">
                    <Rows3 className="w-4 h-4" />
                  </ViewButton>
                </div>
              </div>

              {/* Filters */}
              <div className="max-w-content mx-auto w-full px-5 sm:px-8 pb-2.5 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
                <FilterPill
                  active={activeSource === null && activeCategory === null}
                  onClick={() => { setActiveSource(null); setActiveCategory(null) }}
                  label={`All${total ? ` · ${total}` : ''}`}
                />
                <div className="w-px h-4 bg-border mx-1 shrink-0" />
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
                <div className="w-px h-4 bg-border mx-1 shrink-0" />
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

            <main className="max-w-content mx-auto w-full px-5 sm:px-8 py-6">
              {/* Insights */}
              {!searching && (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-7">
                  <StatTile label="Total items" value={total} accent="emerald" hint="in your library" />
                  <StatTile label="In view" value={filtered.length} accent="sky" hint={activeSource || activeCategory ? 'filtered' : 'all loaded'} />
                  <StatTile label="Processing" value={processing} accent="orange" hint={processing ? 'jobs running' : 'idle'} />
                  <StatTile label="Sources" value={distinctSources} accent="violet" hint="content types" />
                </div>
              )}

              {isLoading ? (
                <LoadingSkeleton />
              ) : filtered.length === 0 ? (
                <EmptyState searching={searching} onAdd={() => setShowIngest(true)} />
              ) : view === 'table' ? (
                <ReelTable reels={filtered} onSelect={setSelected} />
              ) : (
                <div className="space-y-10">
                  {(mixedMode ? landscapeItems : activeSource && activeSource !== 'reel' ? filtered : []).length > 0 && (
                    <section>
                      {mixedMode && <SectionHeading>Articles &amp; Videos</SectionHeading>}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {(mixedMode ? landscapeItems : filtered).map((reel) => (
                          <ReelCard key={reel.id} reel={reel} onClick={() => setSelected(reel)} />
                        ))}
                      </div>
                    </section>
                  )}

                  {(mixedMode ? portraitItems : activeSource === 'reel' || !activeSource ? filtered : []).length > 0 && (
                    <section>
                      {mixedMode && <SectionHeading>Reels</SectionHeading>}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                        {(mixedMode ? portraitItems : filtered).map((reel) => (
                          <ReelCard key={reel.id} reel={reel} onClick={() => setSelected(reel)} />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              )}

              {hasNextPage && !searching && (
                <div className="mt-12 flex flex-col items-center gap-3">
                  <button
                    onClick={() => fetchNextPage()}
                    disabled={isFetchingNextPage}
                    className="px-6 py-2.5 bg-bg-card hover:bg-bg-dark disabled:opacity-40 text-ink-muted text-sm rounded-pill border border-border shadow-sm transition-colors"
                  >
                    {isFetchingNextPage ? 'Loading…' : 'Load more'}
                  </button>
                  <p className="text-xs text-ink-subtle tabular-nums">{allReels.length} / {total}</p>
                </div>
              )}
            </main>
          </>
        )}
      </div>

      {selected && (
        <ReelDetail reel={selected} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} />
      )}
      {showIngest && <IngestModal onClose={() => setShowIngest(false)} />}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}

function ViewButton({ active, onClick, title, children }: {
  active: boolean; onClick: () => void; title: string; children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`p-1.5 rounded-md transition-colors ${
        active ? 'bg-bg-card text-emerald shadow-sm' : 'text-ink-subtle hover:text-ink-muted'
      }`}
    >
      {children}
    </button>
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
      className={`shrink-0 px-3 py-1.5 text-xs font-medium rounded-pill transition-colors ${
        active
          ? 'bg-emerald-soft text-emerald border border-emerald/30'
          : 'border border-border text-ink-muted bg-bg-card hover:border-border-lg hover:text-ink'
      }`}
    >
      {label}
    </button>
  )
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle mb-4 flex items-center gap-2">
      {children}
      <span className="flex-1 h-px bg-border" />
    </h2>
  )
}

function LoadingSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
      {Array.from({ length: 10 }).map((_, i) => (
        <div key={i} className="bg-bg-card border border-border rounded-2xl overflow-hidden shadow-card">
          <div className="aspect-[9/16] skeleton" />
          <div className="p-3 space-y-2">
            <div className="h-3 skeleton rounded-full w-3/4" />
            <div className="h-3 skeleton rounded-full w-1/2" />
          </div>
        </div>
      ))}
    </div>
  )
}

function EmptyState({ searching, onAdd }: { searching: boolean; onAdd: () => void }) {
  return (
    <div className="text-center py-28 border border-dashed border-border rounded-2xl bg-bg-card/50">
      <p className="text-ink-muted text-sm mb-5">
        {searching ? 'No results found' : 'Your library is empty'}
      </p>
      {!searching && (
        <button onClick={onAdd} className="btn-primary text-sm font-semibold px-6 py-2.5">
          Add your first content
        </button>
      )}
    </div>
  )
}
