import { ArrowRight, CheckCircle2, ClipboardCheck, FileText, GitFork, ReceiptText, ShieldCheck } from 'lucide-react'
import { number, rupees } from '../api'
import type { GoalMetric, Outcome, PlanResult, Simulation } from '../types'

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

export function DecisionBrief({ result, option, disabled, onEvidence, onDraft, onDiscuss }: {
  result: Simulation
  option?: PlanResult
  disabled: boolean
  onEvidence: (ids: string[]) => void
  onDraft: (plan: PlanResult) => void
  onDiscuss: () => void
}) {
  const reference = result.baseline.outcome
  const forecast = option?.outcome
  const primary = GOAL_METRICS[result.target.metric]
  const second = primary.key === 'pending'
    ? { key: 'p90_wait_days' as const, label: 'Completed-visit P90', unit: 'days' }
    : { key: 'pending' as const, label: 'Pending at horizon end', unit: 'referrals' }
  const alternative = result.candidates.find((candidate) => candidate.plan.id !== option?.plan.id)
  const excluded = result.rejected[0]
  const measured = option?.guardrails.filter((gate) => ['Effectiveness', 'Equity', 'Resilience'].includes(gate.name)) ?? []
  const canApprove = option?.eligible === true && result.run_meta.status === 'complete'
  const heading = result.run_meta.mode === 'preview' ? 'Quick preview' :
    canApprove && option.plan.id === result.qualifying_plan_id ? 'Recommended intervention' :
      canApprove ? 'Qualified alternative' : 'Decision brief'
  const summary = canApprove ? 'Passed the operational gates and independent seed check.' :
    result.run_meta.mode === 'preview' ? (result.candidates.some((plan) => plan.target_fraction > 0) ?
      'At least one option reached the guarded goal in this preview. Explore Futures to test qualification.' :
      'The tested options fell short of the guarded goal in this preview.') :
      'The tested options fell short of full qualification for local approval.'
  return <section className="decision-brief" aria-labelledby="executive-title">
    <div className="decision-lead">
      <div className="brief-caption"><ClipboardCheck size={17} />
        <h2 id="executive-title">{heading}</h2>
        <span>{result.run_meta.mode === 'preview' ? 'One modeled comparison' : 'Executive decision brief'}</span>
      </div>
      <div className="brief-headline">
        <span className="brief-state">{canApprove ? <CheckCircle2 size={17} /> : <GitFork size={17} />}
          {canApprove ? 'Eligible for local approval' : option ? 'Under review' : 'All options excluded'}</span>
        <h3>{option?.plan.label ?? 'Revisit the goal and operating constraints'}</h3>
        <p>{summary}</p>
      </div>
      <dl className="brief-metrics">
        {[primary, second].map(({ key, label, unit }) => <div key={key}>
          <dt>{label}</dt>
          <dd><strong>{forecast ? reading(forecast[key]) : reading(reference[key])}</strong>
            <small>{unit}</small></dd>
          <span>{forecast ? 'No action ' + reading(reference[key]) : 'No-action projection'}</span>
        </div>)}
        {option && <div><dt>Modeled cost</dt><dd><strong>{rupees.format(option.plan.modeled_cost_inr)}</strong></dd>
          <span>Over {result.target.horizon_weeks} weeks</span></div>}
      </dl>
      <div className="brief-actions">
        {option && <button className="button primary" onClick={() => onDraft(option)} disabled={disabled}>
          <FileText size={16} /> {canApprove ? 'Draft action plan' : 'Save review draft'} <ArrowRight size={16} />
        </button>}
        <button className="button secondary" onClick={() => onEvidence([...result.baseline.evidence_ids, ...(option?.evidence_ids ?? [])])}>
          <ReceiptText size={16} /> Read decision proof
        </button>
        <button className="text-button" onClick={onDiscuss} disabled={disabled}>Ask about this comparison <ArrowRight size={15} /></button>
      </div>
    </div>
    <div className="brief-rationale">
      <div className="section-marker"><ShieldCheck size={19} /><h3>What the checks found</h3></div>
      {canApprove && option.plan.id === result.qualifying_plan_id && <p className="ranking-note">
        The search prioritized {RANKING[result.objective ?? 'robust']} among tested options.
      </p>}
      {measured.length > 0 ? <ul className="brief-checks">
        {measured.map((gate) => <li key={gate.name}><b>{gate.name}</b><p>{gate.explanation}</p></li>)}
      </ul> : <p className="brief-empty">Static constraints left only the no-action reference for this run.</p>}
      <details className="brief-details">
        <summary>Alternatives and assumptions</summary>
        <p>{number.format(result.run_meta.candidates_tested)} options tested · {number.format(result.rejected.length)} excluded before simulation.</p>
        {alternative && <p><b>{alternative.plan.label}.</b> {alternative.guardrails.find((gate) => gate.status === 'fail')?.explanation ??
          (alternative.eligible ? 'Also qualified in the tested futures.' : 'Full approval qualification was unavailable for this option.')}</p>}
        {excluded && <p><b>{excluded.plan.label}.</b> {excluded.reasons[0]}</p>}
        <p>{result.validation}</p>
        <ul>{result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul>
      </details>
    </div>
  </section>
}
