import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ClipboardCheck, FileCheck2, ReceiptText, X } from 'lucide-react'
import { api, number, printDate, rupees } from '../api'
import type { Decision, PlanResult, Simulation } from '../types'
import { goalText, TestStatus } from './Futures'

const message = (error: unknown) => error instanceof Error ? error.message : 'The local decision record is unavailable.'

export function DraftDrawer({ result, plan, onClose, onSaved }: {
  result: Simulation; plan: PlanResult; onClose: () => void; onSaved: (id: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [owner, setOwner] = useState('Wellbeing Operations Lead')
  const [review, setReview] = useState(result.projected_end)
  const [rationale, setRationale] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reviewOnly = result.run_meta.mode !== 'parallel' || result.run_meta.status !== 'complete' || !plan.eligible
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const entry = await api<Decision>('/decisions', {
        method: 'POST',
        body: JSON.stringify({
          result_id: result.id, plan_id: plan.plan.id, owner_role: owner.trim(), review_date: review, rationale,
          // Send the limits this result was tested under so the server can check the draft against them.
          constraints: result.planning_context?.constraints ?? undefined,
        }),
      })
      onSaved(entry.id)
    } catch (failure) {
      setError(message(failure))
    } finally {
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="drawer draft-drawer" aria-labelledby="draft-title" onClose={onClose}>
    <div className="drawer-content">
      <div className="drawer-header">
        <div className="section-marker"><ClipboardCheck size={19} /><h2 id="draft-title">{reviewOnly ? 'Review-only draft' : 'Draft action plan'}</h2></div>
        <button className="icon-button" aria-label="Close draft" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </div>
      <div className="receipt">
        <h3>{plan.plan.label}</h3>
        <p>{goalText(result.target)} · {rupees.format(plan.plan.modeled_cost_inr)} modeled cost</p>
        <p>{reviewOnly ? 'Save the plan and its evidence for review. Approval is unavailable for this run.' :
          'The draft captures the plan, baseline, assumptions, and proof from this comparison.'}</p>
        <form className="draft-form" onSubmit={(event) => void save(event)}>
          <label>Responsible university role<input required minLength={3} maxLength={100} value={owner}
            onChange={(event) => setOwner(event.target.value)} /></label>
          <label>Review date<input type="date" required min={result.projected_start} value={review}
            onChange={(event) => setReview(event.target.value)} /></label>
          <label>Review rationale<textarea rows={4} maxLength={600} value={rationale}
            onChange={(event) => setRationale(event.target.value)} placeholder="Optional operational context" /></label>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy} type="submit">
            {busy ? <span className="spinner" /> : <FileCheck2 size={16} />} {busy ? 'Saving draft…' : 'Save local draft'}
          </button>
        </form>
      </div>
    </div>
  </dialog>
}

export function Decisions({ onThread, highlight, onEvidence, onPlanning }: { onThread: (summary: string) => void; highlight: string | null; onEvidence: (ids: string[]) => void; onPlanning: () => void }) {
  const [entries, setEntries] = useState<Decision[]>([])
  const [selected, setSelected] = useState<string | null>(highlight)
  const [loading, setLoading] = useState(true)
  const [approving, setApproving] = useState(false)
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    api<Decision[]>('/decisions').then((records) => {
      if (active) {
        setEntries(records)
        setSelected((id) => id ?? records[0]?.id ?? null)
      }
    }).catch((failure: unknown) => {
      if (active) setError(message(failure))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [retry])

  async function approve(id: string) {
    if (approving) return
    setApproving(true)
    setError('')
    try {
      const updated = await api<Decision>('/decisions/' + id + '/approve', { method: 'POST', body: '{}' })
      setEntries((old) => old.map((entry) => entry.id === updated.id ? updated : entry))
      setConfirmed(updated.id)
    } catch (failure) {
      setError(message(failure))
    } finally {
      setApproving(false)
    }
  }

  const entry = entries.find((item) => item.id === selected)
  useEffect(() => {
    onThread(entry ? [entry.plan.plan.label, goalText(entry.target), rupees.format(entry.plan.plan.modeled_cost_inr) + ' modeled cost',
      entry.state === 'approved' ? 'Approved locally' : 'Local draft'].join(' · ') : '')
  }, [entry, onThread])
  return <>
    {loading && <p className="loading" role="status"><span className="spinner" /> Loading local decisions…</p>}
    {error && <p className="inline-error" role="alert">{error}
      {entries.length === 0 && <button className="text-button" onClick={() => {
        setError(''); setLoading(true); setRetry((value) => value + 1)
      }}>Retry</button>}
    </p>}
    {!loading && !error && entries.length === 0 && <section className="history-empty">
      <h2>No decisions yet</h2><p>Draft an action plan from a tested solution to start a review.</p>
      <button type="button" className="button secondary" onClick={onPlanning}>Explore possible futures</button>
    </section>}
    {entries.length > 0 && <div className="decisions-grid">
      <section className="card info-card">
        <h2>Decision history</h2>
        <div className="history-list">{entries.map((item) => <button key={item.id} className="history-item"
          aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
          <span>{item.plan.plan.label}<small>{item.state === 'approved' ? 'Approved locally' : 'Draft'} · Review {printDate(item.request.review_date)}</small></span>
        </button>)}</div>
      </section>
      {entry && <section className="card info-card decision-entry" aria-label="Decision record">
        <div className="card-top"><div><h2>{entry.plan.plan.label}</h2><p className="subtle">{goalText(entry.target)}</p></div>
          <span className="pill" role="status" data-approved={entry.state === 'approved' || undefined} data-confirmed={entry.id === confirmed || undefined}>
            <ClipboardCheck size={15} /> {entry.state === 'approved' ? 'Approved locally' : 'Draft'}
          </span>
        </div>
        <dl className="receipt-fields">
          <div><dt>Responsible role</dt><dd>{entry.request.owner_role}</dd></div>
          <div><dt>Review date</dt><dd>{printDate(entry.request.review_date, true)}</dd></div>
          <div><dt>Modeled cost</dt><dd>{rupees.format(entry.plan.plan.modeled_cost_inr)}</dd></div>
          <div><dt>Dataset and model</dt><dd>{entry.dataset_version} · {entry.model_version}</dd></div>
          <div><dt>Still waiting at the end of the simulation</dt><dd>{number.format(entry.baseline.pending)} without action → {number.format(entry.plan.outcome.pending)} with the plan</dd></div>
        </dl>
        {entry.request.rationale && <p className="decision-rationale">{entry.request.rationale}</p>}
        <h3>Proposed actions</h3>
        <ol>{entry.actions.map((action) => <li key={action}>{action}</li>)}</ol>
        <h3>If the plan falls short</h3><p>{entry.contingency}</p>
        <h3>Operational checks</h3>
        <ul className="decision-checks">{entry.plan.guardrails.map((gate) => <li key={gate.name}>
          <span>{gate.name}</span><TestStatus status={gate.status} />
        </li>)}</ul>
        <button className="text-button chart-proof" onClick={() => onEvidence(entry.evidence.map((item) => item.id))}>
          <ReceiptText size={16} /> View saved evidence
        </button>
        <div className="crash-footer">
          <span className="subtle">{entry.followup}</span>
          {entry.state === 'draft' && <button className="button primary" disabled={!entry.plan.eligible || approving}
            onClick={() => void approve(entry.id)}>
            {approving ? <span className="spinner" /> : <ClipboardCheck size={16} />}
            {approving ? 'Approving…' : 'Approve in demo'}
          </button>}
        </div>
        {entry.state === 'draft' && <p className="subtle">{entry.plan.eligible ? 'Approval creates a local audit record for this synthetic exercise.' :
          'Approval requires a completed run that passes the operational gates and the independent seed check.'}</p>}
        {entry.approved_at && <p className="subtle">Audit recorded {new Date(entry.approved_at).toLocaleString()}.</p>}
      </section>}
    </div>}
  </>
}
