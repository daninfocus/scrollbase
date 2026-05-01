import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { askQuestion, getReel } from '../api'
import { CATEGORY_MAP, SOURCE_TYPE_MAP } from '../types'
import type { AskResult, Reel, SourceType } from '../types'
import { ReelDetail } from '../components/ReelDetail'

export function Ask() {
  const [question, setQuestion] = useState('')
  const [category, setCategory] = useState<number | undefined>()
  const [result, setResult] = useState<AskResult | null>(null)
  const [selectedReel, setSelectedReel] = useState<Reel | null>(null)
  const [loadingReelId, setLoadingReelId] = useState<string | null>(null)

  const { mutate, isPending, error } = useMutation({
    mutationFn: () => askQuestion(question.trim(), category),
    onSuccess: (data) => setResult(data),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!question.trim()) return
    setResult(null)
    mutate()
  }

  async function openSource(reelId: string) {
    setLoadingReelId(reelId)
    try {
      const reel = await getReel(reelId)
      setSelectedReel(reel)
    } finally {
      setLoadingReelId(null)
    }
  }

  return (
    <>
      <div className="max-w-3xl mx-auto px-5 sm:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h2 className="text-2xl font-light text-starlight">Ask your library</h2>
          <p className="text-lead text-sm mt-1">Query your saved content with natural language</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 mb-8">
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. How do I sharpen a chisel? What are the health benefits of zone 2 cardio?"
            rows={3}
            className="w-full bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded px-4 py-3 text-sm text-starlight placeholder-lead outline-none transition-colors resize-none"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleSubmit(e)
            }}
          />

          <div className="flex items-center gap-3">
            <select
              value={category ?? ''}
              onChange={(e) => setCategory(e.target.value ? +e.target.value : undefined)}
              className="bg-graphite border border-lead/20 focus:border-mercury-blue/50 rounded-pill px-4 py-2 text-xs text-silver outline-none transition-colors"
            >
              <option value="">All categories</option>
              {Object.entries(CATEGORY_MAP).map(([id, cat]) => (
                <option key={id} value={id}>{cat.name}</option>
              ))}
            </select>

            <button
              type="submit"
              disabled={isPending || !question.trim()}
              className="flex items-center gap-2 bg-mercury-blue hover:bg-[#6175f0] disabled:opacity-30 disabled:cursor-not-allowed text-white px-5 py-2 text-sm font-medium rounded-pill transition-colors"
            >
              {isPending ? 'Thinking…' : 'Ask'}
            </button>

            <span className="text-xs text-lead/50 font-mono">⌘↵</span>
          </div>
        </form>

        {error && (
          <div className="bg-red-950/20 border border-red-900/50 rounded px-4 py-3 text-red-400 text-sm mb-6">
            {(error as Error).message}
          </div>
        )}

        {result && (
          <div className="space-y-6">
            {/* Answer */}
            <div className="bg-midnight-slate border border-lead/20 rounded px-6 py-5">
              <div className="md-body">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {result.answer}
                </ReactMarkdown>
              </div>
              <p className="mt-4 pt-3 border-t border-lead/15 text-xs text-lead">
                {result.chunks_used} chunk{result.chunks_used !== 1 ? 's' : ''} referenced
              </p>
            </div>

            {/* Sources */}
            {result.sources.length > 0 && (
              <div>
                <h3 className="text-[11px] font-medium text-lead uppercase tracking-wider mb-3">
                  Sources
                </h3>
                <div className="space-y-1.5">
                  {result.sources.map((src, i) => {
                    const srcType = SOURCE_TYPE_MAP[(src.source_type as SourceType) ?? 'reel'] ?? SOURCE_TYPE_MAP.reel
                    const isLoading = loadingReelId === src.reel_id
                    return (
                      <button
                        key={i}
                        onClick={() => openSource(src.reel_id)}
                        disabled={!!loadingReelId}
                        className="w-full text-left bg-midnight-slate hover:border-mercury-blue/30 disabled:opacity-50 border border-lead/20 rounded px-4 py-3 transition-colors group"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className="shrink-0 mt-0.5 text-[10px] font-medium text-white px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: srcType.colour }}
                          >
                            {srcType.label}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-starlight group-hover:text-mercury-blue transition-colors truncate">
                              {src.title}
                            </p>
                            <p className="text-[11px] text-lead mt-0.5 line-clamp-2 leading-relaxed">{src.content}</p>
                          </div>
                          <span className="shrink-0 text-xs text-lead group-hover:text-mercury-blue mt-0.5 transition-colors">
                            {isLoading ? '…' : '→'}
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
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
