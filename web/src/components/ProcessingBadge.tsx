import { useEffect, useState } from 'react'
import { getJobStats } from '../api'
import { useQueryClient } from '@tanstack/react-query'

export function ProcessingBadge() {
  const [stats, setStats] = useState<{ pending: number; processing: number } | null>(null)
  const qc = useQueryClient()

  useEffect(() => {
    let active = true
    async function poll() {
      try {
        const s = await getJobStats()
        if (!active) return
        setStats(s)
        if (s.pending + s.processing === 0) qc.invalidateQueries({ queryKey: ['reels'] })
      } catch { /* ignore */ }
    }
    poll()
    const t = setInterval(poll, 4_000)
    return () => { active = false; clearInterval(t) }
  }, [qc])

  const active = (stats?.pending ?? 0) + (stats?.processing ?? 0)
  if (!active) return null

  return (
    <div className="flex items-center gap-2 bg-midnight-slate border border-lead/20 text-silver text-xs px-3 py-1.5 rounded-full">
      <span className="w-1.5 h-1.5 rounded-full bg-mercury-blue animate-pulse shrink-0" />
      {active} processing
    </div>
  )
}
