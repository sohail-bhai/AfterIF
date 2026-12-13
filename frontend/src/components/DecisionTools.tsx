import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ChartScatter, GitFork, ReceiptText } from 'lucide-react'
import { api, number, rupees } from '../api'
import type { RescueOption, RescueOptions, ScenarioName, Simulation } from '../types'
import { DecisionFrontier, effectiveBudget, frontierMetrics } from './DecisionFrontier'
import type { AssumptionChange, ChallengeSource } from './DecisionChallenge'
import { checkLabel } from './labModel'

function describedChange(result: Simulation, option: RescueOption, budget: number | null): AssumptionChange {
  if (option.kind === 'budget') return {
    label: 'Budget',
    before: budget === null ? 'No cap' : rupees.format(budget),
    after: rupees.format(option.value!),
  }
  if (option.kind === 'timeline') return { label: 'Timeline', before: result.target.horizon_weeks + ' weeks', after: option.value + ' weeks' }
  if (option.kind === 'staffing') return { label: 'Plan combinations', before: 'Standard catalogue', after: 'Expanded catalogue' }
  const metric = frontierMetrics[result.target.metric]
  return {
    label: 'Outcome target',
    before: '≤ ' + number.format(result.target.value) + metric.unit,
    after: '≤ ' + number.format(option.value!) + metric.unit,
  }
}

function Blockers({ result }: { result: Simulation }) {
  const counts = new Map<string, number>()
  for (const { guardrails } of result.candidates) {
    for (const { name, status } of guardrails) {
      if (name === 'Evidence' || status === 'pass') continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  const limits = [...new Set(result.rejected.flatMap(({ reasons }) => reasons))]
  return <details className="comparison-details rescue-blockers">
    <summary>Why some plans did not pass</summary>
    {limits.length > 0 && <div>
      <h4>{number.format(result.rejected.length)} ruled out before testing</h4>
      <ul>{limits.map((reason) => <li key={reason}>{reason}</li>)}</ul>
    </div>}
    {result.candidates.length > 0 && <div>
      <h4>Operational checks</h4>
      {counts.size > 0 ? <ul>{[...counts].map(([name, count]) =>
        <li key={name}>{checkLabel(name)} · {number.format(count)} missed or unassessed</li>)}</ul> :
        <p>Independent validation did not establish qualification for any screened plan.</p>}
    </div>}
  </details>
}

export function DecisionTools({ result, reference, canRescue, resume, rescue, onAuthorize, onTestBudget, onEdit, onEvidence }: {
  result: Simulation
  reference?: Simulation
  canRescue: boolean
  resume?: ChallengeSource['frontier']
  rescue?: ChallengeSource['rescue']
  onAuthorize: (option: RescueOption, change: AssumptionChange) => void
  onTestBudget?: (budget: number, planId: string, condition?: ScenarioName) => void
  onEdit: () => void
  onEvidence: (ids: string[]) => void
}) {
  const [rescueOpen, setRescueOpen] = useState(false)
  const [frontierOpen, setFrontierOpen] = useState(!!resume)
  const [selectedPlan, setSelectedPlan] = useState<string | null>(null)
  const [choice, setChoice] = useState<RescueOption['kind'] | null>(null)
  const [report, setReport] = useState<{ key: string; data?: RescueOptions; error?: string } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const requestKey = result.id + ':' + (reference?.id ?? '') + ':' + attempt
  const loaded = report?.key === requestKey ? report : null
  const visibleRescue = rescueOpen && canRescue
  const budget = loaded?.data ? loaded.data.effective_budget_inr : effectiveBudget(result)
  const option = loaded?.data?.options.find((item) => item.kind === choice)
  const reconsidered = resume ?? rescue

  useEffect(() => {
    if (!visibleRescue || loaded) return
    const controller = new AbortController()
    const suffix = reference ? '?reference_id=' + encodeURIComponent(reference.id) : ''
    api<RescueOptions>(`/simulations/results/${result.id}/rescue${suffix}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setReport({ key: requestKey, data })
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setReport({ key: requestKey, error: error instanceof Error ? error.message : 'Recovery options could not be loaded.' })
      })
    return () => controller.abort()
  }, [visibleRescue, loaded, result.id, reference?.id, requestKey])

  function inspect(id: string) {
    setSelectedPlan(id)
    setFrontierOpen(true)
    requestAnimationFrame(() => {
      const frontier = document.getElementById('decision-frontier')
      frontier?.scrollIntoView({ block: 'nearest' })
      frontier?.focus({ preventScroll: true })
    })
  }

  function authorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (option && canRescue) onAuthorize(option, describedChange(result, option, budget))
  }

  return <div className="decision-tools">
    <div className="decision-tools-actions">
      {canRescue && <button type="button" className="button primary" aria-expanded={visibleRescue}
        aria-controls="decision-rescue" onClick={() => setRescueOpen(!rescueOpen)}><GitFork size={16} /> Find a way forward</button>}
      <button type="button" className="button secondary" aria-expanded={frontierOpen} aria-controls="decision-frontier"
        onClick={() => setFrontierOpen(!frontierOpen)}><ChartScatter size={16} />
        {frontierOpen ? 'Hide cost comparison' : 'Compare cost and impact'}</button>
    </div>
    {visibleRescue && <section className="decision-rescue" id="decision-rescue" aria-labelledby="decision-rescue-title">
      <header><h3 id="decision-rescue-title">Find a way forward</h3>
        <p>Consider one change at a time. Every rerun applies the staffing limits, service and access checks, stress scenarios, and independent validation.</p>
      </header>
      <Blockers result={result} />
      {!loaded && <p className="rescue-message" role="status">Checking the saved run and pricing feasible changes…</p>}
      {loaded?.error && <p className="rescue-message" role="alert">{loaded.error} <button type="button" className="text-button"
        onClick={() => setAttempt(attempt + 1)}>Try again</button></p>}
      {loaded?.data && loaded.data.options.length === 0 && <p className="rescue-message">The saved results support no single change in this search.</p>}
      {loaded?.data && loaded.data.options.length > 0 && <form onSubmit={authorize}>
        <fieldset>
          <legend>Compare possible changes</legend>
          <div className="rescue-options">{loaded.data.options.map((item) => {
            const change = describedChange(result, item, budget)
            const plan = [...result.candidates, ...result.rejected].find((itemPlan) => itemPlan.plan.id === item.plan_id)?.plan
            return <article className="rescue-option" key={item.kind} data-chosen={choice === item.kind || undefined}>
              <label>
                <input type="radio" name="rescue-change" value={item.kind} checked={choice === item.kind} onChange={() => setChoice(item.kind)} />
                <span><b>{change.label}</b><span className="rescue-change-line">{change.before}<ArrowRight size={13} aria-hidden="true" /><strong>{change.after}</strong></span></span>
              </label>
              <div className="rescue-option-context">
                <span className="rescue-provenance" data-validated={item.validated_before || undefined}>
                  {item.validated_before ? 'Previously validated plan' : 'Needs simulation'}
                </span>
                {item.kind === 'budget' && item.value !== null && budget !== null && <strong>{rupees.format(item.value - budget)} more</strong>}
                {item.repriced_cost_inr != null && <strong>{rupees.format(item.repriced_cost_inr)} at the revised horizon</strong>}
              </div>
              {plan && <h4>{plan.label}</h4>}
              <p>{item.explanation}</p><p className="subtle">{item.tradeoff}</p>
              <div className="rescue-option-links">
                {item.plan_id && <button type="button" className="text-button" onClick={() => inspect(item.plan_id!)}>Find on frontier <ArrowRight size={13} /></button>}
                {item.evidence_ids.length > 0 && <button type="button" className="text-button" onClick={() => onEvidence(item.evidence_ids)}>
                  <ReceiptText size={14} /> {item.validated_before ? 'Earlier evidence' : 'Evidence'}
                </button>}
              </div>
            </article>
          })}</div>
        </fieldset>
        <div className="rescue-authorize">
          <button type="submit" className="button primary" disabled={!option}>Run with these changes <ArrowRight size={16} /></button>
          <button type="button" className="text-button" onClick={onEdit}>Edit goal and limits manually</button>
        </div>
      </form>}
    </section>}
    {frontierOpen && <DecisionFrontier result={result} reference={reference} selected={selectedPlan ?? resume?.planId ?? rescue?.planId ?? null}
      resumedPlan={resume?.planId} initialCondition={resume?.condition}
      returnedPlan={reconsidered?.wasExcluded ? reconsidered.planId : null}
      onSelect={setSelectedPlan} onEvidence={onEvidence} onTestBudget={onTestBudget} />}
  </div>
}
