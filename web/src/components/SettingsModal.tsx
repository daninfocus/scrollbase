import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Upload, X, XCircle } from 'lucide-react'
import { getCookieStatus, getTwitterCookieStatus, saveTwitterCookies, uploadCookies } from '../api'

type Status = { exists: boolean; updated_at: string | null }

function formatDate(iso: string | null) {
  if (!iso) return null
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
  })
}

function StatusBadge({ status }: { status: Status | null }) {
  if (!status) return null
  return status.exists ? (
    <span className="flex items-center gap-1 text-xs text-orange">
      <CheckCircle2 className="w-3 h-3" />
      active{status.updated_at ? ` · ${formatDate(status.updated_at)}` : ''}
    </span>
  ) : (
    <span className="flex items-center gap-1 text-xs text-status-crit-text">
      <XCircle className="w-3 h-3" />
      not set
    </span>
  )
}

export function SettingsModal({ onClose }: { onClose: () => void }) {
  // ── Instagram ──
  const [igStatus, setIgStatus] = useState<Status | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [uploadDone, setUploadDone] = useState(false)
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Twitter ──
  const [twStatus, setTwStatus] = useState<Status | null>(null)
  const [twValue, setTwValue] = useState('')
  const [twSaving, setTwSaving] = useState(false)
  const [twError, setTwError] = useState('')
  const [twDone, setTwDone] = useState(false)

  useEffect(() => {
    getCookieStatus().then(setIgStatus).catch(() => {})
    getTwitterCookieStatus().then(setTwStatus).catch(() => {})
  }, [])

  async function handleFile(file: File) {
    setUploadError('')
    setUploadDone(false)
    setUploading(true)
    try {
      const updated = await uploadCookies(file)
      setIgStatus(updated)
      setUploadDone(true)
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  function onFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (file) handleFile(file)
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files?.[0]
    if (file) handleFile(file)
  }

  async function handleSaveTwitter() {
    setTwError('')
    setTwDone(false)
    setTwSaving(true)
    try {
      const updated = await saveTwitterCookies(twValue)
      setTwStatus(updated)
      setTwDone(true)
      setTwValue('')
    } catch (err: unknown) {
      setTwError(err instanceof Error ? err.message : 'Save failed')
    } finally {
      setTwSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink/25 backdrop-blur-badge" onClick={onClose} />

      <div className="relative bg-bg-card border border-border rounded-2xl shadow-pop w-full max-w-md">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-ink">Settings</h2>
            <p className="text-xs text-ink-subtle mt-0.5">Credentials &amp; configuration</p>
          </div>
          <button onClick={onClose} className="text-ink-subtle hover:text-ink transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* ── Instagram ── */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-medium text-ink-subtle uppercase tracking-wider">Instagram cookies</h3>
              <StatusBadge status={igStatus} />
            </div>

            <p className="text-xs text-ink-subtle mb-3 leading-relaxed">
              Required for Instagram reels. Export using the{' '}
              <span className="text-ink-muted">Get cookies.txt LOCALLY</span>{' '}
              browser extension, then drop the file below.
            </p>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => inputRef.current?.click()}
              className={`border border-dashed rounded p-5 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-orange bg-orange-dim'
                  : 'border-border-md hover:border-border-lg'
              }`}
            >
              <Upload className="w-5 h-5 text-ink-subtle mx-auto mb-2" />
              {uploading
                ? <p className="text-xs text-ink-muted">Uploading…</p>
                : uploadDone
                ? <p className="text-xs text-orange">cookies.txt saved ✓</p>
                : <p className="text-xs text-ink-subtle">
                    drop <span className="text-ink-muted">cookies.txt</span> or click to browse
                  </p>
              }
            </div>

            <input ref={inputRef} type="file" accept=".txt,text/plain" className="hidden" onChange={onFileInput} />
            {uploadError && <p className="mt-2 text-xs text-status-crit-text">{uploadError}</p>}
          </section>

          <div className="border-t border-border" />

          {/* ── Twitter / X ── */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-[11px] font-medium text-ink-subtle uppercase tracking-wider">Twitter / X cookies</h3>
              <StatusBadge status={twStatus} />
            </div>

            <p className="text-xs text-ink-subtle mb-3 leading-relaxed">
              Required for full thread scraping. Open Twitter in DevTools →{' '}
              <span className="text-ink-muted">Application → Cookies</span> and copy{' '}
              <span className="text-ink-muted">auth_token</span> and{' '}
              <span className="text-ink-muted">ct0</span> values.
            </p>

            <textarea
              value={twValue}
              onChange={(e) => setTwValue(e.target.value)}
              placeholder="auth_token=abc123; ct0=xyz789"
              rows={3}
              className="w-full bg-bg-dark border border-border focus:border-emerald focus:ring-2 focus:ring-emerald/15 rounded outline-none text-xs text-ink-muted placeholder-ink-subtle px-3 py-2 resize-none transition-colors font-mono"
            />

            {twError && <p className="mt-1 text-xs text-status-crit-text">{twError}</p>}
            {twDone && <p className="mt-1 text-xs text-orange">Twitter cookies saved ✓</p>}

            <button
              onClick={handleSaveTwitter}
              disabled={!twValue.trim() || twSaving}
              className="mt-3 w-full bg-orange hover:bg-orange-light text-white text-sm font-medium py-2.5 rounded-pill disabled:opacity-30 transition-colors"
            >
              {twSaving ? 'Saving…' : 'Save cookies'}
            </button>
          </section>
        </div>
      </div>
    </div>
  )
}
