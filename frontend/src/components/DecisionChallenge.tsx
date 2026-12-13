import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, CircleAlert, ReceiptText, X } from 'lucide-react'
import { number, rupees } from '../api'
import type { Job, PlanResult, ScenarioName, Simulation } from '../types'
import { BrandMark } from './BrandMark'
import { checkLabel, closestTestedPlanLabel, preferredPlan } from './labModel'
import { aggregateMeets, VERDICT_LABEL, verdictFor } from './solutions'
import { campusThumbnail } from './campus/site'

export type Assumption = 'budget' | 'staffing' | 'demand' | 'shortage' | 'goal'
type AssumptionField = {
  label: string
  initial: number
  min: number
  max: number
  step: number | 'any'
  strict?: 'min' | 'max'
  format: (value: number) => string
}
export type AssumptionOption = {
  id: Assumption
  action: string
  label: string
  before: string
  reason: string
  unavailable?: boolean
} & ({ field: AssumptionField; replacement?: never } | { field?: never; replacement: string })

export type AssumptionChange = { label: string; before: string; after: string }
export type ChallengeSource = {
  resultId: string; planId: string; planLabel: string; change: AssumptionChange
  wasQualified?: boolean
  focused?: boolean
  rescue?: { planId: string | null; wasExcluded: boolean }
  frontier?: { planId: string; wasExcluded: boolean; condition?: ScenarioName }
}

export function ChallengeEditor({ plan, options, onClose, onTest }: {
  plan: PlanResult
  options: AssumptionOption[]
  onClose: () => void
  onTest: (id: Assumption, value: string, change: AssumptionChange) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, setSelected] = useState(() => options.find((item) => !item.unavailable) ?? options[0])
  const [value, setValue] = useState(String(selected.field?.initial ?? ''))
  const [error, setError] = useState('')
  const field = selected.field

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (selected.unavailable) return
    const entered = Number(value)
    if ((field?.strict === 'min' && entered <= field.min) || (field?.strict === 'max' && entered >= field.max)) {
      setError(field.strict === 'min' ? 'Enter a larger increase than the one already tested.' : 'Enter a lower target than the one already tested.')
      return
    }
    const after = selected.field ? selected.field.format(entered) : selected.replacement
    dialog.current?.close()
    onTest(selected.id, value, { label: selected.label, before: selected.before, after })
  }

  return <dialog className="drawer challenge-editor" ref={dialog} aria-labelledby="challenge-editor-title" onClose={onClose}>
    <div className="drawer-content">
      <header className="drawer-header">
        <div className="section-marker"><BrandMark size={22} /><h2 id="challenge-editor-title">Challenge this decision</h2></div>
        <button type="button" className="icon-button" aria-label="Close challenge" onClick={() => dialog.current?.close()}><X size={20} /></button>
      </header>
      <div className="challenge-editor-intro">
        <span>Plan that passed</span><h3>{plan.plan.label}</h3>
        <p>This plan passed under the original assumptions. Change one and test the plans again from the same starting waiting list.</p>
      </div>
      <form onSubmit={submit}>
        <fieldset className="challenge-options">
          <legend>What would you change?</legend>
          {options.map((option) => <label key={option.id}>
            <input type="radio" name="challenge-assumption" checked={selected.id === option.id} disabled={option.unavailable}
              onChange={() => { setSelected(option); setValue(String(option.field?.initial ?? '')); setError('') }} />
            <span>{option.action}</span>{option.unavailable && <small>Already at the limit</small>}
          </label>)}
        </fieldset>
        <div className="challenge-edit" key={selected.id}>
          <span className="challenge-original"><span>Original {selected.label.toLowerCase()}</span><strong>{selected.before}</strong></span>
          <ArrowRight size={17} aria-hidden="true" />
          {field ? <label><span>{field.label}</span><input type="number" required min={field.min} max={field.max} step={field.step}
            value={value} onChange={(event) => { setValue(event.target.value); setError('') }} /></label> :
            <span className="challenge-original"><span>New rule</span><strong>{selected.replacement}</strong></span>}
        </div>
        <p className="subtle">{selected.reason}</p>
        {error && <p role="alert" className="inline-error">{error}</p>}
        <button type="submit" className="button primary" disabled={selected.unavailable}>Retest plans <ArrowRight size={16} /></button>
      </form>
    </div>
  </dialog>
}

function OutcomeMovement({ previous, updated, excluded }: { previous?: PlanResult; updated?: PlanResult | null; excluded?: boolean }) {
  const measure = (value: number, unit: string) => number.format(value) + unit
  const rows = [
    { label: 'Modeled cost', from: previous?.plan.modeled_cost_inr, to: updated?.plan.modeled_cost_inr,
      read: (value: number) => rupees.format(value), change: ['less', 'more'] },
    { label: 'Median first wait near the end', from: previous?.outcome.final_four_week_median_days,
      to: updated?.outcome.final_four_week_median_days, read: (value: number) => measure(value, ' days'), change: ['shorter', 'longer'] },
    { label: 'Referrals still waiting', from: previous?.outcome.pending, to: updated?.outcome.pending,
      read: (value: number) => measure(value, ''), change: ['fewer', 'more'] },
  ]
  return <dl className="challenge-movement" aria-label="Previous and updated projections">
    {rows.map(({ label, from, to, read, change }) => {
      const max = Math.max(from ?? 0, to ?? 0, 1)
      const delta = from != null && to != null ? to - from : null
      return <div key={label}>
        <dt>{label}</dt>
        <dd className="challenge-movement-values">{[from, to].map((value, index) => <span key={index}>
          <span className="sr-only">{index === 0 ? 'Previous' : 'Updated'} </span>
          <strong>{value === undefined
            ? (index === 1 && excluded ? 'Not tested' : <span aria-label="Awaiting projection">—</span>)
            : value === null ? 'Unavailable' : read(value)}</strong>
          {value != null && <i aria-hidden="true" style={{ inlineSize: value / max * 100 + '%' }} />}
        </span>)}</dd>
        {delta !== null && <dd className="challenge-movement-delta">{Math.abs(delta) < .05 ? 'No change' : read(Math.abs(delta)) + ' ' + change[delta > 0 ? 1 : 0]}</dd>}
      </div>
    })}
  </dl>
}

export function ChallengeComparison({ source, previous, referenceError, updated, working, job, error, canRetry, onRetry, onEdit, onReview, onCancel, cancelling, onEvidence, tools, canRescue }: {
  source: ChallengeSource
  previous?: Simulation
  referenceError?: boolean
  updated: Simulation | null
  working: boolean
  job: Job | null
  error?: string
  canRetry: boolean
  onRetry: () => void
  onEdit: () => void
  onReview?: () => void
  onCancel?: () => void
  cancelling: boolean
  onEvidence: (ids: string[]) => void
  tools?: ReactNode
  canRescue?: boolean
}) {
  const isFocused = Boolean(source.focused || updated?.focus_plan_id || previous?.focus_plan_id)
  const original = previous?.baseline.plan.id === source.planId ? previous.baseline :
    previous?.candidates.find(({ plan }) => plan.id === source.planId)
  const retained = updated?.candidates.find(({ plan }) => plan.id === source.planId)
  const excluded = updated?.rejected.find(({ plan }) => plan.id === source.planId)
  const focusedExcluded = Boolean(isFocused && excluded && !retained)
  const tested = updated?.run_meta.status === 'complete'
  const passing = tested ? updated.candidates.filter(({ eligible }) => eligible) : []
  const qualifying = passing.find(({ plan }) => plan.id === updated?.qualifying_plan_id)
  const compared = focusedExcluded ? undefined : updated && (qualifying ?? preferredPlan(updated) ?? updated.baseline)
  const verdict = qualifying ? source.frontier ? 'A plan qualifies at the new budget' :
    source.rescue ? 'A plan qualifies in the recovery test' :
    isFocused && source.wasQualified === false ? 'This solution now qualifies' :
    qualifying.plan.id === source.planId ? 'The same plan still qualifies' : 'A different plan qualifies' :
    tested ? (focusedExcluded ? 'Excluded before testing' :
      isFocused && retained ? VERDICT_LABEL[verdictFor(updated, retained, aggregateMeets(updated, retained))] :
      'No plan qualifies') :
      updated ? 'Testing ended before qualification' : working ? 'Testing updated assumptions' :
        job?.status === 'cancelled' ? 'Updated test cancelled' : 'Updated test unavailable'
  const reconsidered = source.frontier ?? source.rescue
  const returnedPlan = reconsidered?.wasExcluded && updated?.candidates.find(({ plan }) => plan.id === reconsidered.planId)
  const previousExclusions = new Set(previous?.rejected.map(({ plan }) => plan.id))
  const newlyExcluded = previous && updated ? updated.rejected.filter(({ plan }) => !previousExclusions.has(plan.id)) : []
  const evidence = Array.from(new Set([...(original?.evidence_ids ?? []), ...(compared?.evidence_ids ?? []),
    ...(previous?.baseline.evidence_ids ?? []), ...(updated?.baseline.evidence_ids ?? [])]))
  const blocked = excluded?.reasons.join(' ')
  const missed = retained?.guardrails.find(({ name, status }) => name !== 'Evidence' && status !== 'pass')?.explanation
  const failedCheck = tested && !qualifying && compared !== updated?.baseline ?
    compared?.guardrails.find(({ name, status }) => name !== 'Evidence' && status !== 'pass') : undefined
  const comparedLabel = qualifying ? 'Top qualifying plan' : compared && compared === updated?.baseline ? 'No-action projection' :
    tested ? compared?.plan.id === updated?.closest_plan_id ? closestTestedPlanLabel : 'Tested plan — not recommended' :
      'Plan tested in the partial run'
  const opening = previous?.run_meta.opening_pending ?? updated?.run_meta.opening_pending ?? null
  const previousHorizon = previous?.target.horizon_weeks ?? 0
  const updatedHorizon = updated?.target.horizon_weeks ?? previousHorizon
  const maximumPending = Math.max(1, opening ?? 0, previous?.baseline.outcome.pending ?? 0, updated?.baseline.outcome.pending ?? 0,
    original?.outcome.pending ?? 0, compared?.outcome.pending ?? 0)
  const maximumSlots = Math.max(1, previous?.baseline.outcome.available_slots ?? 0, updated?.baseline.outcome.available_slots ?? 0,
    original?.outcome.available_slots ?? 0, compared?.outcome.available_slots ?? 0)
  const previousCampus = useMemo(() => original && campusThumbnail(original.plan, {
    outcome: original.outcome, opening, horizon: previousHorizon, maximumPending, maximumSlots,
  }), [original, opening, previousHorizon, maximumPending, maximumSlots])
  const updatedCampus = useMemo(() => compared && campusThumbnail(compared.plan, {
    outcome: compared.outcome, opening, horizon: updatedHorizon, maximumPending, maximumSlots,
  }), [compared, opening, updatedHorizon, maximumPending, maximumSlots])

  return <section className="challenge-comparison" aria-labelledby="challenge-comparison-title"
    data-outcome={tested ? qualifying ? 'qualified' : 'withheld' : undefined}>
    <header>
      <h2 id="challenge-comparison-title">Decision challenge</h2>
      <p className="challenge-change"><b>{source.change.label}</b><span>{source.change.before}</span><ArrowRight size={16} aria-label="changed to" />
        <strong>{source.change.after}</strong></p>
    </header>
    <div className="challenge-pair">
      <article className="challenge-previous" data-excluded={!!excluded || undefined}>
        <header><span>{source.wasQualified === false ? 'Previous tested result' : 'Previous qualifying plan'}</span><h3>{source.planLabel}</h3></header>
        <img className="challenge-campus" src={previousCampus ?? campusThumbnail()}
          data-template={!previousCampus || undefined} alt="" width="560" height="336" />
        <p className="challenge-campus-caption">{excluded ? <><CircleAlert size={14} /> Ruled out by the updated limits</> :
          source.wasQualified === false ? 'Modeled under the original settings' : 'Qualified under the original settings'}</p>
      </article>
      <article className="challenge-updated" data-challenge-update>
        <header><span>{source.frontier ? 'Budget test' : source.rescue ? 'Recovery test' : 'Updated test'}</span><div role="status"><h3>{verdict}</h3></div></header>
        <img className="challenge-campus" src={updatedCampus ?? campusThumbnail()}
          data-template={!updatedCampus || undefined} alt="" width="560" height="336" />
        <p className="challenge-campus-caption">
          {focusedExcluded ? <><span>Excluded before testing</span><strong>{source.planLabel}</strong></> :
            compared ? <><span>{comparedLabel}</span><strong>{compared.plan.label}</strong></> : working ? 'Campus waiting for the modeled result' :
            error || job?.error || 'Run the updated test to see which plans pass.'}
        </p>
      </article>
    </div>
    {working && <div className="challenge-progress">
      <div><p>{job?.total_planned ? `${number.format(job.processed)} of ${number.format(job.total_planned)} planned runs completed` :
        'Submitting the updated assumptions'}</p>
        <progress aria-label="Updated test progress" value={job?.total_planned ? job.processed : undefined} max={job?.total_planned || undefined} />
      </div>
      {onCancel && <button type="button" className="text-button" onClick={onCancel} disabled={cancelling}>
        {cancelling ? 'Cancelling…' : 'Cancel updated test'}
      </button>}
    </div>}
    {tested && !qualifying && <aside className="challenge-approval-hold">
      <CircleAlert size={17} /> <div><b>Approval withheld{failedCheck && ' · ' + checkLabel(failedCheck.name)}</b>
        <p>{focusedExcluded ? blocked : failedCheck?.explanation ?? 'The updated test found no plan that passed every operational check.'}</p></div>
    </aside>}
    {returnedPlan && <div className="rescue-returned" data-eligible={returnedPlan.eligible && tested || undefined} aria-live="polite">
      <b>Back in the tested set</b><span>{returnedPlan.plan.label} · {returnedPlan.eligible && tested ? 'Qualified under the revised settings' :
        tested ? 'Did not qualify in the revised run' : 'Qualification still unconfirmed'}</span>
    </div>}
    {updated && job?.cache_hit && <p className="rescue-reused subtle">Reused the saved result for these exact settings.</p>}
    {(original || compared || focusedExcluded) && <OutcomeMovement previous={original} updated={compared} excluded={focusedExcluded} />}
    {updated && <div className="challenge-comparison-body">
      {(excluded || missed || (!retained && tested)) && <p className="challenge-plan-check"><b>{source.planLabel}</b>
        {' '}{excluded ? 'was ruled out before testing. ' + blocked : missed || 'was outside the set of plans tested in this run.'}</p>}
      {original && compared && <>
        <p className="subtle challenge-model-note">The campuses show the modeled end states on shared scales. Appointment capacity covers each run’s full horizon.</p>
      </>}
      {referenceError && <p className="subtle">The original projections could not be loaded from the local server.</p>}
      {passing.length > 1 && <details className="comparison-details">
        <summary>{number.format(passing.length)} plans passed the updated checks</summary>
        <ul>{passing.map(({ plan }) => <li key={plan.id}>{plan.label}</li>)}</ul>
      </details>}
      {previous && (newlyExcluded.length > 0 ? <details className="comparison-details">
        <summary>{number.format(newlyExcluded.length)} {newlyExcluded.length === 1 ? 'plan newly ruled out' : 'plans newly ruled out'}</summary>
        <ul className="challenge-exclusions">{newlyExcluded.map(({ plan, reasons }) => <li key={plan.id}><b>{plan.label}</b> <span>{reasons.join(' ')}</span></li>)}</ul>
      </details> : tested && <p className="subtle">The change ruled out no additional plans before testing.</p>)}
      <details className="comparison-details">
        <summary>Assumptions and limits</summary>
        {previous && <p><b>Previous test</b> · {previous.baseline.scenarios.map(({ label }) => label).join(', ')}. {previous.validation}</p>}
        <p><b>Updated test</b> · {updated.baseline.scenarios.map(({ label }) => label).join(', ')}. {updated.validation}</p>
        <ul>{updated.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>
      </details>
      {tools}
      <div className="challenge-next">
        {onReview && tested && (qualifying || !canRescue) && <button type="button" className="button primary" onClick={qualifying ? onReview : onEdit}>
          {qualifying ? 'Review updated decision' : 'Revise the goal or limits'} <ArrowRight size={16} />
        </button>}
        {evidence.length > 0 && <button type="button" className="text-button" onClick={() => onEvidence(evidence)}>
          <ReceiptText size={15} /> View comparison evidence
        </button>}
      </div>
    </div>}
    {!working && !updated && <div className="challenge-retry">
      <button type="button" className="button primary" onClick={canRetry ? onRetry : onEdit}>
        {canRetry ? 'Retry updated test' : 'Edit goal and limits'} <ArrowRight size={16} />
      </button>
    </div>}
  </section>
}
