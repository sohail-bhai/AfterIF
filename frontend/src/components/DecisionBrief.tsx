import { useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowRight, CheckCircle2, CircleAlert, ClipboardCheck, FileText, GitFork, ReceiptText, ShieldCheck } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import type { GoalMetric, Outcome, Overview, PlanResult, Simulation } from '../types'
import { campusThumbnail } from './campus/site'
import { checkLabel, closestTestedPlanLabel } from './labModel'

const GOAL_METRICS: Record<GoalMetric, { key: keyof Outcome; label: string; unit: string }> = {
  median_first_wait_days: { key: 'final_four_week_median_days', label: 'Typical wait near the end', unit: 'days' },
  p90_wait_days: { key: 'final_four_week_p90_days', label: 'Final-period P90 wait', unit: 'days' },
  backlog_end: { key: 'pending', label: 'Still waiting at the end', unit: 'referrals' },
  overdue_rate: { key: 'overdue_rate', label: 'Pending overdue share', unit: '%' },
}

const reading = (value: number | null) => value === null ? 'Unavailable' : number.format(value)
const RANKING = {
  robust: 'resilience across tested futures',
  minimum_cost: 'the lowest qualifying modeled cost',
  best_outcome: 'the best guarded target outcome',
  least_added_capacity: 'the fewest added scheduled slots',
}

export function DecisionBrief({ result, overview, option, disabled, stale, onEvidence, onDraft, onDiscuss, onEdit, onChallenge, tools }: {
  result: Simulation
  overview: Overview
  option?: PlanResult
  disabled: boolean
  stale: boolean
  onEvidence: (ids: string[]) => void
  onDraft: (plan: PlanResult) => void
  onDiscuss: () => void
  onEdit: () => void
  onChallenge?: () => void
  tools?: ReactNode
}) {
  const [lens, setLens] = useState(0)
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
  const tickStep = largestMedian < 20 ? Math.ceil(largestMedian / 4) : Math.ceil(largestMedian / 20) * 5
  const scale = tickStep * 4
  const preview = result.run_meta.mode === 'preview'
  const complete = result.run_meta.status === 'complete'
  const noPlansTested = !preview && complete && result.candidates.length === 0
  const noPlanPassed = !preview && complete && !noPlansTested && !result.candidates.some((candidate) => candidate.eligible)
  const closest = noPlanPassed && option?.plan.id === result.closest_plan_id
  const canApprove = !preview && complete && option?.eligible === true
  const approvalWithheld = !stale && !preview && !canApprove
  const planLabel = canApprove ? 'Selected intervention' : closest ? closestTestedPlanLabel : 'Tested plan — not recommended'
  const medianRows = [
    { label: 'Past typical wait', source: 'Synthetic records', value: historicalMedian, kind: 'historical' },
    { label: 'No action', source: 'Modeled future', value: before, kind: 'no-action' },
    ...(option ? [{ label: planLabel, source: 'Modeled future', value: after, kind: 'with-plan' }] : []),
  ]
  const second = primary.key === 'pending'
    ? { key: 'p90_wait_days' as const, label: 'Completed-visit P90', unit: 'days' }
    : { key: 'pending' as const, label: 'Still waiting at the end', unit: 'referrals' }
  const alternative = result.candidates.find((candidate) => candidate.plan.id !== option?.plan.id)
  const excluded = result.rejected[0]
  const measured = option?.guardrails.filter((gate) => ['Effectiveness', 'Equity', 'Resilience'].includes(gate.name)) ?? []
  const evidenceLimit = option?.guardrails.find((gate) => gate.name === 'Evidence' && gate.status === 'not_assessed')
  const firstMiss = option?.guardrails.find((gate) => gate.name !== 'Evidence' && gate.status !== 'pass')
  const previewOutcome = result.candidates.length === 0 ? 'The limits ruled out all plans before testing.' :
    result.candidates.some((plan) => plan.target_fraction > 0) ? 'A plan met the goal and service limits in this preview.' :
      'No tested plan met the goal and service limits in this preview.'
  const specimen = option && result.run_meta.mode === 'parallel' ? campusThumbnail(option.plan) : undefined
  const heading = stale ? 'Previous decision brief' : preview ? 'Quick preview' : !complete ? 'Incomplete comparison' :
    noPlansTested ? 'No plans tested' : noPlanPassed ? 'No plan qualified' :
      canApprove && option?.plan.id === result.qualifying_plan_id ? 'Recommended intervention' :
        canApprove ? 'Qualified alternative' : 'Decision brief'
  const summary = stale ? 'This result used the previous goal and limits. Test the new settings to check which plans pass.' :
    canApprove ? 'This plan met the goal and service checks on a fresh set of simulated conditions.' :
    preview ? previewOutcome + ' Use Explore possible futures to check more than one set of conditions.' :
    !complete ? 'Testing ended before we could confirm which plans passed.' :
    noPlansTested ? 'Your limits ruled out every available plan before testing.' :
    firstMiss ? (firstMiss.status === 'fail' ? 'The plan missed the check for ' : 'The model could not assess the check for ') +
      checkLabel(firstMiss.name).toLowerCase() + '.' :
      option ? 'This plan did not pass every check needed for local review.' : 'Your limits ruled out every available plan before testing.'
  const actions = <div className="brief-actions">
    {(!canApprove || stale) && <button className="button primary" onClick={onEdit} disabled={disabled}>Edit goal and limits <ArrowRight size={16} /></button>}
    {option && !stale && <button className={'button ' + (canApprove ? 'primary' : 'secondary')} onClick={() => onDraft(option)} disabled={disabled}>
      <FileText size={16} /> {canApprove ? 'Draft action plan' : 'Save review draft'} <ArrowRight size={16} />
    </button>}
    {onChallenge && <button className="button secondary" onClick={onChallenge}><GitFork size={16} /> Challenge this decision</button>}
    <button className="button secondary" onClick={() => onEvidence([
      ...(historical ? [historical.id] : []), ...result.baseline.evidence_ids, ...(option?.evidence_ids ?? []),
    ])}><ReceiptText size={16} /> View evidence</button>
    <button className="text-button" onClick={onDiscuss} disabled={disabled || stale}>Ask about the overall comparison <ArrowRight size={15} /></button>
  </div>
  return <section className="decision-brief" aria-labelledby="executive-title" data-mode={result.run_meta.mode}
    data-withheld={approvalWithheld || stale || undefined}>
    <header className="decision-masthead">
      <div className="brief-caption"><ClipboardCheck size={17} />
        <h2 id="executive-title">{heading}</h2>
      </div>
      <div className="brief-headline">
        <span className="brief-state">{canApprove && !stale ? <CheckCircle2 size={17} /> : approvalWithheld ? <CircleAlert size={17} /> : <GitFork size={17} />}
          {stale ? 'Needs a new test' : canApprove ? 'Eligible for local approval' : !complete ? 'Incomplete' :
            noPlansTested ? 'Not tested' : approvalWithheld ? 'Approval withheld' : option ? 'Tested plan' : 'No plans tested'}</span>
        <h3 data-brief-title>{option?.plan.label ?? 'Revisit the goal and limits'}</h3>
        {!approvalWithheld && <p>{summary}</p>}
      </div>
      {specimen && <img className="review-model" data-review-model src={specimen} alt="" width="280" height="168" />}
    </header>
      {approvalWithheld && <section className="brief-approval-hold" aria-label="Why approval is withheld">
        <h4>{firstMiss ? checkLabel(firstMiss.name) : 'Operational checks'}</h4>
        <p>{firstMiss?.explanation ?? summary}</p>
        {actions}
      </section>}
      {approvalWithheld && tools}
      {result.run_meta.mode === 'parallel' && <section className="brief-waits" aria-label="Typical first-appointment wait comparison">
        <header><h4>Typical first-appointment wait</h4>
          {canApprove && !stale && improvement !== null && improvement > 0 && <span className="brief-improvement"><ArrowDownRight size={17} />
            {number.format(improvement)} days shorter vs no action</span>}
        </header>
        <p className="sr-only">All three waits use a common scale from zero to {number.format(scale)} days.</p>
        <div className="future-lens"><h4>Future Lens</h4>
          <div className="lens-switch">{medianRows.map((row,i) => <button key={row.kind} aria-pressed={lens === i}
            onClick={() => setLens(i)}>{['Historical university', 'Future without action', 'Future with this plan'][i]}</button>)}</div>
          <div aria-live="polite"><strong>{reading(medianRows[lens].value)}{medianRows[lens].value !== null && ' days'}</strong>
            <span>{medianRows[lens].source} · {lens === 0 ? 'Completed first visits in the reporting period' : 'Completed first visits near the end of the simulation'}</span></div>
          <div className="lens-track"><i style={{width: (medianRows[lens].value ?? 0) / scale * 100 + '%'}}/></div>
          <button className="text-button" disabled={lens === 0 && !historical} onClick={() => onEvidence(lens === 0 ? [historical!.id] : lens === 1 ? result.baseline.evidence_ids : option!.evidence_ids)}>Explain this number</button>
        </div>
        <details open={approvalWithheld || undefined}><summary>Compare all waiting times</summary>
        <dl className="brief-wait-grid" data-scale-max={scale}>
          {medianRows.map(({ label, source, value, kind }) => <div key={kind} className={'brief-wait-card ' + kind}>
            <dt>{label}</dt>
            <dd><span className="brief-wait-number"><strong>{reading(value)}</strong>{value !== null && ' days'}</span>
              <small>{source}</small>
              <span className="brief-wait-track" aria-hidden="true">
                {value !== null && <i style={{ width: value / scale * 100 + '%' }} />}
              </span>
            </dd>
          </div>)}
        </dl>
        <div className="brief-wait-axis" aria-hidden="true">{[0, 1, 2, 3, 4].map((tick) =>
          <span key={tick}>{number.format(tick * tickStep)}{tick === 4 && ' days'}</span>)}</div></details>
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
          <span>Over {result.target.horizon_weeks} weeks{constraints?.budget_inr != null && <> · {rupees.format(constraints.budget_inr - option.plan.modeled_cost_inr)} remaining</>}</span></div>}
      </dl>
      {result.run_meta.mode === 'parallel' && <ul className="brief-constraints" aria-label="Planning constraints">
        <li>{number.format(result.target.value)} {primary.unit} target</li><li>{result.target.horizon_weeks} weeks</li>
        {constraints?.budget_inr != null ? <li>{rupees.format(constraints.budget_inr)} budget</li> : <li>No budget cap</li>}
        {constraints?.hiring_policy === 'no_permanent' && <li>No permanent hiring</li>}
        {constraints?.hiring_policy === 'none' && <li>No additional staffing</li>}
        {constraints?.max_temporary_staff != null && <li>Up to {constraints.max_temporary_staff} temporary staff</li>}
        {constraints?.max_overtime_hours != null && <li>Up to {constraints.max_overtime_hours} overtime hours</li>}
        {constraints?.max_lead_weeks != null && <li>Lead time up to {constraints.max_lead_weeks} weeks</li>}
      </ul>}
      {!approvalWithheld && actions}
      {!approvalWithheld && tools}
    </div>
    <details className="brief-rationale">
      <summary><ShieldCheck size={17} /> Why the plan {canApprove ? 'passed' : 'fell short'}</summary>
      {canApprove && option.plan.id === result.qualifying_plan_id && <p className="ranking-note">
        The search prioritized {RANKING[result.objective ?? 'robust']} among tested options.
      </p>}
      {measured.length > 0 ? <ul className="brief-checks">
        {measured.map((gate) => <li key={gate.name}><b>{checkLabel(gate.name)}</b><p>{gate.explanation}</p></li>)}
      </ul> : <p className="brief-empty">{option ? 'The saved comparison has limited assessment coverage.' :
        'Static constraints left only the no-action reference for this run.'}</p>}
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
    </details>
    </div>
  </section>
}
