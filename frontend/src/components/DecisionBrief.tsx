import { ArrowDownRight, ArrowRight, CheckCircle2, ClipboardCheck, FileText, GitFork, ReceiptText, ShieldCheck } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import type { GoalMetric, Outcome, Overview, PlanResult, Simulation } from '../types'

const GOAL_METRICS: Record<GoalMetric, { key: keyof Outcome; label: string; unit: string }> = {
  median_first_wait_days: { key: 'final_four_week_median_days', label: 'Final-period median wait', unit: 'days' },
  p90_wait_days: { key: 'final_four_week_p90_days', label: 'Final-period P90 wait', unit: 'days' },
  backlog_end: { key: 'pending', label: 'Pending at horizon end', unit: 'referrals' },
  overdue_rate: { key: 'overdue_rate', label: 'Pending overdue share', unit: '%' },
}

const reading = (value: number | null) => value === null ? 'Unavailable' : number.format(value)
const RANKING = {
  robust: 'resilience across tested futures',
  minimum_cost: 'the lowest qualifying modeled cost',
  best_outcome: 'the best guarded target outcome',
  least_added_capacity: 'the fewest added scheduled slots',
}

export function DecisionBrief({ result, overview, option, disabled, onEvidence, onDraft, onDiscuss }: {
  result: Simulation
  overview: Overview
  option?: PlanResult
  disabled: boolean
  onEvidence: (ids: string[]) => void
  onDraft: (plan: PlanResult) => void
  onDiscuss: () => void
}) {
  const reference = result.baseline.outcome
  const forecast = option?.outcome
  const primary = GOAL_METRICS[result.target.metric]
  const constraints = result.planning_context?.constraints
  const historical = result.evidence.find((entry) => entry.metric_id === 'first_wait' && entry.data_kind === 'synthetic_observed') ??
    overview.evidence.find((entry) => entry.metric_id === 'first_wait' && entry.dataset_version === result.run_meta.dataset_version &&
      JSON.stringify(entry.scope) === JSON.stringify(result.planning_context?.scope))
  const value = historical?.value
  const historicalMedian = value && typeof value === 'object' && 'median_days' in value &&
    typeof value.median_days === 'number' ? value.median_days : null
  const before = reference.final_four_week_median_days
  const after = forecast?.final_four_week_median_days ?? null
  const improvement = before !== null && after !== null ? before - after : null
  const largestMedian = Math.max(historicalMedian ?? 0, before ?? 0, after ?? 0, 1)
  const medianColumns = [
    { label: 'Historical median', source: 'Synthetic records', value: historicalMedian, kind: 'historical' },
    { label: 'No action', source: 'Modeled future', value: before, kind: 'no-action' },
    { label: 'Selected intervention', source: 'Modeled future', value: after, kind: 'with-plan' },
  ]
  const second = primary.key === 'pending'
    ? { key: 'p90_wait_days' as const, label: 'Completed-visit P90', unit: 'days' }
    : { key: 'pending' as const, label: 'Pending at horizon end', unit: 'referrals' }
  const alternative = result.candidates.find((candidate) => candidate.plan.id !== option?.plan.id)
  const excluded = result.rejected[0]
  const measured = option?.guardrails.filter((gate) => ['Effectiveness', 'Equity', 'Resilience'].includes(gate.name)) ?? []
  const evidenceLimit = option?.guardrails.find((gate) => gate.name === 'Evidence' && gate.status === 'not_assessed')
  const canApprove = option?.eligible === true && result.run_meta.status === 'complete'
  const heading = result.run_meta.mode === 'preview' ? 'Quick preview' :
    canApprove && option.plan.id === result.qualifying_plan_id ? 'Recommended intervention' :
      canApprove ? 'Qualified alternative' : 'Decision brief'
  const summary = canApprove ? 'Passed the operational gates and independent seed check.' :
    result.run_meta.mode === 'preview' ? (result.candidates.some((plan) => plan.target_fraction > 0) ?
      'At least one option reached the guarded goal in this preview. Explore Futures to test qualification.' :
      'The tested options fell short of the guarded goal in this preview.') :
    result.run_meta.status === 'partial' ? 'Local approval requires a completed run.' :
    option ? 'This intervention fell short of qualification for local approval.' :
      'The run found no qualifying intervention.'
  return <section className="decision-brief" aria-labelledby="executive-title" data-mode={result.run_meta.mode}>
    <header className="decision-masthead">
      <div className="brief-caption"><ClipboardCheck size={17} />
        <h2 id="executive-title">{heading}</h2>
        <span>{result.run_meta.mode === 'preview' ? 'One modeled comparison' : 'Executive decision brief'}</span>
      </div>
      <div className="brief-headline">
        <span className="brief-state">{canApprove ? <CheckCircle2 size={17} /> : <GitFork size={17} />}
          {canApprove ? 'Eligible for local approval' : option ? 'Under review' : 'All options excluded'}</span>
        <h3 data-brief-title>{option?.plan.label ?? 'Revisit the goal and operating constraints'}</h3>
        <p>{summary}</p>
      </div>
    </header>
      {result.run_meta.mode === 'parallel' && <section className="brief-waits" aria-label="Median first-appointment wait comparison">
        <header><h4>Median first-appointment wait</h4>
          {improvement !== null && improvement > 0 && <span className="brief-improvement"><ArrowDownRight size={17} />
            {number.format(improvement)} days shorter vs no action</span>}
        </header>
        <dl className="brief-wait-grid">
          {medianColumns.map(({ label, source, value, kind }) => <div key={kind} className={'brief-wait-card ' + kind}>
            <dt>{label}</dt>
            <dd><strong>{reading(value)}</strong>{value !== null && <span> days</span>}</dd>
            <small>{source}</small>
            {value !== null && <div className="brief-wait-track" aria-hidden="true"><i style={{ width: value / largestMedian * 100 + '%' }} /></div>}
          </div>)}
        </dl>
        <p className="brief-wait-scope">{historical && <span>Historical period {printDate(historical.scope.period.start)} to {printDate(historical.scope.period.end, true)}. </span>}
          Projections average the last {Math.min(4, result.target.horizon_weeks)} weeks’ median across modeled futures.</p>
      </section>}
    <div className="decision-details">
    <div className="decision-lead">
      <dl className="brief-metrics">
        {(result.run_meta.mode === 'parallel' && primary.key === 'final_four_week_median_days' ? [second] : [primary, second]).map(({ key, label, unit }) => <div key={key}>
          <dt>{label}</dt>
          <dd><strong>{forecast ? reading(forecast[key]) : reading(reference[key])}</strong>
            <small>{unit}</small></dd>
          <span>{forecast ? 'No action ' + reading(reference[key]) : 'No-action projection'}</span>
        </div>)}
        {option && <div><dt>Modeled cost</dt><dd><strong>{rupees.format(option.plan.modeled_cost_inr)}</strong></dd>
          <span>Over {result.target.horizon_weeks} weeks</span></div>}
      </dl>
      {result.run_meta.mode === 'parallel' && <ul className="brief-constraints" aria-label="Planning constraints">
        <li>{number.format(result.target.value)} {primary.unit} target</li><li>{result.target.horizon_weeks} weeks</li>
        {constraints?.budget_inr != null && <li>{rupees.format(constraints.budget_inr)} budget</li>}
        {constraints?.hiring_policy === 'no_permanent' && <li>No permanent hiring</li>}
        {constraints?.hiring_policy === 'none' && <li>No additional staffing</li>}
        {constraints?.max_temporary_staff != null && <li>Up to {constraints.max_temporary_staff} temporary staff</li>}
        {constraints?.max_overtime_hours != null && <li>Up to {constraints.max_overtime_hours} overtime hours</li>}
        {constraints?.max_lead_weeks != null && <li>Lead time up to {constraints.max_lead_weeks} weeks</li>}
      </ul>}
      <div className="brief-actions">
        {option && <button className="button primary" onClick={() => onDraft(option)} disabled={disabled}>
          <FileText size={16} /> {canApprove ? 'Draft action plan' : 'Save review draft'} <ArrowRight size={16} />
        </button>}
        <button className="button secondary" onClick={() => onEvidence([
          ...(historical ? [historical.id] : []), ...result.baseline.evidence_ids, ...(option?.evidence_ids ?? []),
        ])}>
          <ReceiptText size={16} /> Read decision proof
        </button>
        <button className="text-button" onClick={onDiscuss} disabled={disabled}>Ask about this comparison <ArrowRight size={15} /></button>
      </div>
    </div>
    <aside className="brief-rationale">
      <div className="section-marker"><ShieldCheck size={19} /><h3>What the checks found</h3></div>
      {canApprove && option.plan.id === result.qualifying_plan_id && <p className="ranking-note">
        The search prioritized {RANKING[result.objective ?? 'robust']} among tested options.
      </p>}
      {measured.length > 0 ? <ul className="brief-checks">
        {measured.map((gate) => <li key={gate.name}><b>{gate.name}</b><p>{gate.explanation}</p></li>)}
      </ul> : <p className="brief-empty">Static constraints left only the no-action reference for this run.</p>}
      {evidenceLimit && <p className="brief-evidence-limit">{evidenceLimit.explanation}</p>}
      <details className="brief-details">
        <summary>Alternatives and assumptions</summary>
        <p>{number.format(result.run_meta.candidates_tested)} options tested · {number.format(result.rejected.length)} excluded before simulation.</p>
        {alternative && <p><b>{alternative.plan.label}.</b> {alternative.guardrails.find((gate) => gate.status === 'fail')?.explanation ??
          (alternative.eligible ? 'Also qualified in the tested futures.' : 'Full approval qualification was unavailable for this option.')}</p>}
        {excluded && <p><b>{excluded.plan.label}.</b> {excluded.reasons[0]}</p>}
        <p>{result.validation}</p>
        <ul>{result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>
      </details>
    </aside>
    </div>
  </section>
}
