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
      <div className="bg-bg-card border border-border rounded-2xl w-full max-w-sm p-8">
        <h1 className="font-display text-2xl font-light text-ink mb-1 tracking-tight">Scrollbase</h1>
        <p className="text-ink-subtle text-sm mb-6">Enter your API key to continue.</p>
        <form onSubmit={submit} className="space-y-4">
          <input
            type="password"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="API key"
            autoFocus
            className="w-full bg-bg-dark border border-border focus:border-orange/60 rounded-lg px-3 py-2 text-sm text-ink placeholder-ink-subtle outline-none transition-colors"
          />
          <button
            type="submit"
            disabled={!key.trim()}
            className="w-full bg-orange hover:bg-orange-light disabled:opacity-50 text-white text-sm py-2 rounded-lg transition-colors font-medium"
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
