import { useEffect, useRef } from 'react'
import { CirclePower, Laptop, RotateCcw, X } from 'lucide-react'

export function DemoControls({ configured, offline, busy, resetting, error, onOffline, onReset, onReplay, onClose }: {
  configured: boolean; offline: boolean; busy: boolean; resetting: boolean; error: string
  onOffline: (value: boolean) => void; onReset: () => void; onReplay: () => void; onClose: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} onClose={onClose} className="demo-dialog" aria-labelledby="demo-settings-title">
    <header>
      <div className="section-marker"><CirclePower size={20} /><h2 id="demo-settings-title">Demo controls</h2></div>
      <button className="icon-button" aria-label="Close demo controls" onClick={() => ref.current?.close()}><X size={18} /></button>
    </header>
    <label className="offline-toggle">
      <Laptop size={20} />
      <span><strong>Use offline analyst</strong><small>{configured ?
        'Run the demonstration with the local analytics tools.' : 'The local analyst is active for this workspace.'}</small></span>
      <input type="checkbox" checked={offline || !configured} disabled={!configured || busy}
        onChange={(event) => onOffline(event.target.checked)} />
    </label>
    <button className="text-button" disabled={busy || resetting} onClick={onReplay}><RotateCcw size={16}/> Replay onboarding</button>
    <p>Reset opens a fresh demonstration session with the same synthetic dataset. Previous audit records stay in the local database.</p>
    {busy && <p className="subtle">Reset is available once the current investigation or simulation finishes.</p>}
    {error && <p className="inline-error" role="alert">{error}</p>}
    <div className="demo-dialog-actions">
      <button className="button secondary" type="button" onClick={() => ref.current?.close()}>Done</button>
      <button className="button primary" type="button" disabled={busy || resetting} onClick={onReset}>
        <RotateCcw size={16} /> {resetting ? 'Resetting…' : 'Reset demo'}
      </button>
    </div>
  </dialog>
}
