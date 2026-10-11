import { useEffect, useState, type FormEvent } from 'react'
import { Library } from './pages/Library'
import { setApiKey } from './auth'

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [key, setKey] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!key.trim()) return
    setApiKey(key.trim())
    onUnlock()
  }

  return (
    <div className="min-h-screen bg-bg flex items-center justify-center p-4">
      <div className="bg-bg-card border border-border rounded-2xl shadow-card w-full max-w-sm p-8">
        <div className="flex items-center gap-2.5 mb-5">
          <span
            className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-bold shadow-emerald"
            style={{ background: 'linear-gradient(180deg, #2a9074 0%, #1f7a5f 100%)' }}
          >
            s
          </span>
          <h1 className="text-xl font-semibold text-ink tracking-tight">scrollbase</h1>
        </div>
        <p className="text-ink-muted text-sm mb-6">Enter your API key to continue.</p>
        <form onSubmit={submit} className="space-y-4">
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="API key"
            autoFocus
            className="w-full bg-bg-dark border border-border focus:border-emerald focus:ring-2 focus:ring-emerald/15 rounded-lg px-3 py-2 text-sm text-ink placeholder-ink-subtle outline-none transition-all"
          />
          <button
            type="submit"
            disabled={!key.trim()}
            className="btn-primary w-full text-sm py-2.5 font-semibold"
          >
            Unlock
          </button>
        </form>
      </div>
    </div>
  )
}

export default function App() {
  const [locked, setLocked] = useState(false)

  useEffect(() => {
    function onUnauthorized() {
      setLocked(true)
    }
    window.addEventListener('scrollbase:unauthorized', onUnauthorized)
    return () => window.removeEventListener('scrollbase:unauthorized', onUnauthorized)
  }, [])

  if (locked) {
    return (
      <LockScreen
        onUnlock={() => setLocked(false)}
      />
    )
  }

  return <Library />
}
