import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpen, Plus, Trash2, X } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  deleteKnowledgePage,
  generateKnowledgePage,
  getGenerationStatus,
  getKnowledgePage,
  listKnowledgePages,
} from '../api'
import { CATEGORY_MAP } from '../types'
import type { KnowledgePage, KnowledgePageSummary } from '../types'

// ── Generate dialog ──────────────────────────────────────────────────────────

function GenerateDialog({ onClose }: { onClose: () => void }) {
  const [topic, setTopic] = useState('')
  const [category, setCategory] = useState<number | undefined>()
  const [pollingId, setPollingId] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const { mutate, isPending } = useMutation({
    mutationFn: () => generateKnowledgePage(topic.trim(), category),
    onSuccess: (data) => setPollingId(data.job_id),
  })

  const { data: statusData } = useQuery({
    queryKey: ['gen-status', pollingId],
    queryFn: () => getGenerationStatus(pollingId!),
    enabled: !!pollingId,
    refetchInterval: (query) => {
      const s = query.state.data?.status
      return s === 'done' || s === 'failed' ? false : 2_000
    },
  })

  // Close and refresh when done
  useEffect(() => {
    if (statusData?.status === 'done') {
      queryClient.invalidateQueries({ queryKey: ['knowledge-pages'] })
      onClose()
    }
  }, [statusData?.status, queryClient, onClose])

  const isRunning = isPending || (!!pollingId && statusData?.status !== 'failed')
  const isFailed = statusData?.status === 'failed'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-gray-900 border border-gray-800 rounded-2xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-white">Generate knowledge page</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs text-gray-400 mb-1">Topic</label>
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Sharpening techniques, Zone 2 training"
              disabled={isRunning}
              className="w-full bg-gray-800 border border-gray-700 focus:border-purple-500 rounded-lg px-3 py-2 text-sm text-gray-100 placeholder-gray-500 outline-none transition-colors disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-400 mb-1">Category (optional)</label>
            <select
              value={category ?? ''}
              onChange={(e) => setCategory(e.target.value ? +e.target.value : undefined)}
              disabled={isRunning}
              className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-gray-300 outline-none w-full disabled:opacity-50"
            >
              <option value="">All categories</option>
              {Object.entries(CATEGORY_MAP).map(([id, cat]) => (
                <option key={id} value={id}>{cat.icon} {cat.name}</option>
              ))}
            </select>
          </div>

          {isRunning && !isFailed && (
            <p className="text-xs text-purple-400 animate-pulse">
              Generating… this may take 30–60 seconds
            </p>
          )}

          {isFailed && (
            <p className="text-xs text-red-400 bg-red-900/20 border border-red-900/40 rounded-lg p-2">
              {statusData?.error ?? 'Generation failed. Try again.'}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              onClick={onClose}
              className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm py-2 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => { setPollingId(null); mutate() }}
              disabled={!topic.trim() || isRunning}
              className="flex-1 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-sm py-2 rounded-lg transition-colors"
            >
              {isRunning ? 'Generating…' : isFailed ? 'Retry' : 'Generate'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Page view ────────────────────────────────────────────────────────────────

function PageView({ summary, onClose }: { summary: KnowledgePageSummary; onClose: () => void }) {
  const queryClient = useQueryClient()

  const { data: page, isLoading } = useQuery<KnowledgePage>({
    queryKey: ['knowledge-page', summary.id],
    queryFn: () => getKnowledgePage(summary.id),
  })

  const { mutate: doDelete } = useMutation({
    mutationFn: () => deleteKnowledgePage(summary.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-pages'] })
      onClose()
    },
  })

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-gray-950 overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 bg-gray-950/90 backdrop-blur border-b border-gray-800 px-4 sm:px-6 py-4 flex items-center gap-4">
        <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
          <X className="w-5 h-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-white truncate">{summary.topic}</h2>
          <p className="text-xs text-gray-500">
            {summary.reel_count} source{summary.reel_count !== 1 ? 's' : ''} ·{' '}
            {new Date(summary.updated_at).toLocaleDateString()}
          </p>
        </div>
        <button
          onClick={() => { if (confirm('Delete this knowledge page?')) doDelete() }}
          className="text-gray-500 hover:text-red-400 transition-colors"
          title="Delete page"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Content */}
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-8">
        {isLoading ? (
          <div className="space-y-3 animate-pulse">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-4 bg-gray-800 rounded" style={{ width: `${60 + (i * 13) % 40}%` }} />
            ))}
          </div>
        ) : page ? (
          <div className="md-body">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {page.content}
            </ReactMarkdown>
          </div>
        ) : (
          <p className="text-gray-500">Failed to load page.</p>
        )}
      </div>
    </div>
  )
}

// ── Knowledge page ───────────────────────────────────────────────────────────

export function Knowledge() {
  const [showGenerate, setShowGenerate] = useState(false)
  const [viewing, setViewing] = useState<KnowledgePageSummary | null>(null)

  const { data: pages = [], isLoading } = useQuery<KnowledgePageSummary[]>({
    queryKey: ['knowledge-pages'],
    queryFn: listKnowledgePages,
    refetchInterval: 30_000,
  })

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold text-white mb-1">Knowledge base</h2>
          <p className="text-gray-400 text-sm">AI-generated summaries synthesised from your saved content.</p>
        </div>
        <button
          onClick={() => setShowGenerate(true)}
          className="flex items-center gap-2 bg-purple-600 hover:bg-purple-500 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
        >
          <Plus className="w-4 h-4" />
          Generate page
        </button>
      </div>

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="bg-gray-900 rounded-xl p-5 border border-gray-800 animate-pulse">
              <div className="h-5 bg-gray-800 rounded w-2/3 mb-3" />
              <div className="h-3 bg-gray-800 rounded w-1/3" />
            </div>
          ))}
        </div>
      ) : pages.length === 0 ? (
        <div className="text-center py-24">
          <BookOpen className="w-12 h-12 text-gray-700 mx-auto mb-4" />
          <p className="text-gray-500 text-lg mb-2">No knowledge pages yet</p>
          <p className="text-gray-600 text-sm mb-4">
            Generate a page to synthesise what you've learned on a topic.
          </p>
          <button
            onClick={() => setShowGenerate(true)}
            className="text-purple-400 hover:text-purple-300 text-sm underline"
          >
            Generate your first page →
          </button>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pages.map((page) => {
            const cat = page.category_id ? CATEGORY_MAP[page.category_id] : null
            return (
              <button
                key={page.id}
                onClick={() => setViewing(page)}
                className="text-left bg-gray-900 hover:bg-gray-800 border border-gray-800 hover:border-gray-700 rounded-xl p-5 transition-colors group"
              >
                <h3 className="font-semibold text-white mb-2 line-clamp-2 group-hover:text-purple-300 transition-colors">
                  {page.topic}
                </h3>
                <div className="flex items-center gap-2 flex-wrap text-xs text-gray-500">
                  {cat && (
                    <span
                      className="px-2 py-0.5 rounded-full text-white font-medium"
                      style={{ backgroundColor: cat.colour }}
                    >
                      {cat.icon} {cat.name}
                    </span>
                  )}
                  <span>{page.reel_count} source{page.reel_count !== 1 ? 's' : ''}</span>
                  <span>·</span>
                  <span>{new Date(page.updated_at).toLocaleDateString()}</span>
                </div>
              </button>
            )
          })}
        </div>
      )}

      {showGenerate && <GenerateDialog onClose={() => setShowGenerate(false)} />}
      {viewing && <PageView summary={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}
