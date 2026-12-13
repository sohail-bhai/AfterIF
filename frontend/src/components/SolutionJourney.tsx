import { useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleAlert, FileText, FlaskConical, ReceiptText, ShieldCheck, Sparkles } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import { checkLabel } from './labModel'
import {
  ATTAINMENT_MINIMUM, GOAL_PLAIN, STAFF_LEVELS, VERDICT_LABEL, evidence, goalSentence, verdictFor,
  type SolutionInfo, type SolutionKey,
} from './solutions'
import type { GoalMetric, Job, Outcome, Plan, PlanResult, ScenarioName, Signal, Simulation } from '../types'

export type SolutionSetup = {
  metric: GoalMetric
  value: string
  weeks: string
  budget: string
  hiring: 'no_permanent' | 'any' | 'none'
  staff: string
}

const SCENARIO_LABEL: Record<string, string> = {
  normal: 'Normal conditions', high_demand: 'Demand +20%', exams: 'Exam-period spike',
  staff_shortage: 'Two staff unavailable', combined: 'Combined demand and staffing shock', custom: 'Custom stress',
}

const MEASURE_HEADLINE: Record<SolutionKey, keyof Outcome> = {
  reuse: 'unused_slots',
  combined: 'unused_slots',
  staff: 'available_slots',
  intake: 'pending_over_21',
  handoff: 'median_wait_days',
  booking: 'final_four_week_median_days',
  list: 'unused_slots',
  contact: 'pending_over_21',
}
const MEASURE_LABEL: Partial<Record<keyof Outcome, string>> = {
  unused_slots: 'Unused appointment slots',
  available_slots: 'Appointment slots offered',
  pending_over_21: 'Requests waiting over three weeks',
  median_wait_days: 'Typical completed wait',
  final_four_week_median_days: 'Typical completed wait',
}

const value = (item: number | null, unit = '') => item === null ? '—' : number.format(Math.round(item * 10) / 10) + unit

function JourneyRail({ stage }: { stage: number }) {
  const steps = ['Discover', 'Understand', 'Explore', 'Decide']
  return <ol className="journey-rail" aria-label="Journey progress">
    {steps.map((label, index) => <li key={label} aria-current={index === stage ? 'step' : undefined}
      data-state={index < stage ? 'done' : index === stage ? 'current' : 'next'}>
      <span aria-hidden="true">{index < stage ? <Check size={12} /> : index + 1}</span>{label}
    </li>)}
  </ol>
}

export function ChangeMeasure({ value, onChange }: { value: GoalMetric; onChange: (metric: GoalMetric) => void }) {
  return <label className="measure-choice">Measure the goal with
    <select value={value} onChange={(event) => onChange(event.target.value as GoalMetric)}>
      <option value="median_first_wait_days">Typical completed first-appointment wait</option>
      <option value="p90_wait_days">Wait for the students who waited longest</option>
      <option value="backlog_end">Requests still waiting at the end</option>
      <option value="overdue_rate">Share of requests waiting over three weeks</option>
    </select><ChevronDown size={14} aria-hidden="true" />
  </label>
}

export function SolutionJourney({ info, planKey, signal, pool, setup, onSetup, onTest, onCompareAll, onSwitch, onEvidence, disabled, running, job, scenarios, advanced, notice, plan }: {
  info: SolutionInfo
  planKey: SolutionKey
  signal: Signal | null
  pool: Signal[]
  setup: SolutionSetup
  onSetup: (patch: Partial<SolutionSetup>) => void
  onTest: () => void
  onCompareAll: () => void
  onSwitch: (key: SolutionKey) => void
  onEvidence: (ids: string[]) => void
  disabled: boolean
  running: boolean
  job: Job | null
  scenarios: ScenarioName[]
  advanced: ReactNode
  notice?: string
  plan?: Plan | null
}) {
  const [basic, setBasic] = useState(false)
  const goalField = useRef<HTMLInputElement>(null)
  const measures = evidence(planKey, signal, pool)
  const plain = GOAL_PLAIN[setup.metric]
  const aim = plain.aim
  const steps = info.mechanism
  const screening = job?.screening_futures ?? null
  const stage = !job ? 'Preparing the current waiting list'
    : job.status === 'complete' ? 'Checking the result'
      : screening && job.processed < screening ? 'Comparing the current waiting list with the same conditions for every plan'
        : 'Testing this solution and rechecking the result on new conditions'
  const alternatives: Partial<Record<SolutionKey, SolutionKey>> = planKey === 'reuse'
    ? { staff: 'staff', combined: 'combined' } : planKey === 'staff' ? { combined: 'combined', reuse: 'reuse' }
      : { reuse: 'reuse', staff: 'staff', intake: 'intake' }
  const staffBlocked = !!info.staff && setup.hiring === 'none'
  return <section className="solution-journey" aria-label={'Selected solution: ' + info.action}>
    <JourneyRail stage={2} />
    {signal && <p className="solution-origin"><ArrowLeft size={14} aria-hidden="true" />
      From the finding <b>{signal.title}</b> · {printDate(signal.context.scope.period.start)}–{printDate(signal.context.scope.period.end)}</p>}
    {notice && <p className="plan-callout" role="status">{notice}</p>}
    <div className="solution-hero">
      <span className="sig-kicker"><Sparkles size={14} aria-hidden="true" /> Possible solution</span>
      <h1>{info.headline}</h1>
      <p className="solution-meaning">{info.meaning}</p>
      <ol className="solution-mechanism" aria-label="How this solution works">
        {steps.map((step, index) => <li key={step}><span aria-hidden="true">{index + 1}</span><b>{step}</b>
          {index < 2 && <ArrowRight size={16} aria-hidden="true" className="mechanism-arrow" />}</li>)}
      </ol>
      <div className="solution-why">
        <h2>Why consider it?</h2>
        {measures.length > 0 ? <ul className="solution-records">
          {measures.map((measure) => <li key={measure.label + measure.source.id}>
            <span><b>{measure.text}</b> {measure.label.toLowerCase()}</span>
            <span className="subtle">· {measure.source.scope} · {measure.source.period}
              {' '}<button type="button" className="text-button" onClick={() => onEvidence(measure.source.evidence)}
                disabled={!measure.source.evidence.length}
                aria-label={'Show the record for ' + measure.label + ' from ' + measure.source.title}>
                <ReceiptText size={13} /> Record
              </button></span>
          </li>)}
        </ul> : <p>{signal?.consequence ?? info.meaning}</p>}
        {info.caveat && <p className="subtle">{info.caveat}</p>}
        <div className="solution-why-actions">
          {measures.length === 0 && <button type="button" className="text-button" onClick={() => onEvidence(signal?.evidence_ids ?? [])}>
            <ReceiptText size={16} /> Show evidence
          </button>}
          {info.cost && <span className="subtle">Modeled cost · {info.cost}</span>}
        </div>
      </div>
    </div>

    <section className="solution-setup" aria-labelledby="solution-setup-title">
      <div className="solution-setup-head"><h2 id="solution-setup-title">How should we test it?</h2>
        <span className="pill">Suggested defaults · editable</span></div>
      <div className="solution-fields">
        <label className="solution-field"><span>{aim}</span>
          <span className="solution-input"><input ref={goalField} aria-label={'Goal value (' + plain.unit + ')'} type="number" min="0"
            max="50000" step="any" required value={setup.value} disabled={disabled}
            onChange={(event) => onSetup({ value: event.target.value })} /><em>{plain.unit}</em></span>
        </label>
        <label className="solution-field"><span>within</span>
          <span className="solution-input"><input aria-label="Time to meet the goal (weeks)" type="number" min="1" max="12" required
            value={setup.weeks} disabled={disabled} onChange={(event) => onSetup({ weeks: event.target.value })} /><em>weeks</em></span>
        </label>
        <label className="solution-field"><span>with a planning budget of
          {' '}{setup.budget ? rupees.format(Number(setup.budget)) : 'no cap'}</span>
          <span className="solution-input"><input aria-label="Planning budget (INR)" type="number" min="0" max="10000000"
            required value={setup.budget} disabled={disabled} onChange={(event) => onSetup({ budget: event.target.value })} /><em>INR</em></span>
        </label>
        <label className="solution-field"><span>and</span>
          <select aria-label="Staffing rule" value={setup.hiring} disabled={disabled}
            onChange={(event) => onSetup({ hiring: event.target.value as SolutionSetup['hiring'] })}>
            <option value="no_permanent">no permanent hiring</option>
            <option value="none">no additional staff</option>
            <option value="any">staffing changes allowed</option>
          </select>
        </label>
        {info.staff && <label className="solution-field"><span>Temporary counsellors</span>
          <select aria-label="Temporary counsellors" value={setup.staff} disabled={disabled}
            onChange={(event) => onSetup({ staff: event.target.value })}>
            {STAFF_LEVELS.map((level) => <option key={level} value={String(level)}>
              {level} counsellor{level === 1 ? '' : 's'}</option>)}
          </select></label>}
      </div>
      <div className="solution-basis">
        <p>{plain.meaning}</p>
        {info.capacity && <p>{info.capacity}</p>}
        {info.setting && <p>{info.setting}</p>}
        {info.startNote && <p>{info.startNote}</p>}
        {plan && <p><b>Exact plan to test · {plan.label}.</b> Modeled cost {rupees.format(plan.modeled_cost_inr)} over
          {setup.weeks} weeks, starting {plan.lead_weeks ? 'week ' + (plan.lead_weeks + 1) : 'in week 1'}.</p>}
        <p className="subtle">The suggested goal comes from the agreed wellbeing review policy.
          The budget is a demonstration planning figure, not a university record.</p>
      </div>
      {staffBlocked && <p className="plan-callout warning" role="status">
        This solution needs temporary staffing, but your rule says no additional staff. The model would exclude it before testing.
        {' '}<button type="button" className="text-button" disabled={disabled} onClick={() => onSetup({ hiring: 'no_permanent' })}>
          Allow temporary staffing to test this solution</button>
      </p>}
      <div className="solution-actions">
        <button type="button" className="button primary" onClick={onTest} disabled={disabled || staffBlocked}>
          <FlaskConical size={17} /> {running ? 'Testing this solution…' : 'See how much this could help'} <ArrowRight size={16} />
        </button>
        <button type="button" className="text-button" onClick={() => setBasic(!basic)} aria-expanded={basic}>
          {basic ? 'Hide advanced settings' : 'Advanced settings'}</button>
        <button type="button" className="button ghost" onClick={onCompareAll}>
          Compare all solutions for me <ArrowRight size={16} /></button>
      </div>
      {basic && <div className="solution-advanced">{advanced}
        <ChangeMeasure value={setup.metric} onChange={(metric) => onSetup({ metric })} /></div>}
      {running && <div className="solution-progress" role="status" aria-live="polite">
        <p><span className="spinner" /> {stage}{job ? ' · ' + job.processed + ' of ' + job.total_planned + ' modeled runs' : '…'}</p>
        <progress max={job?.total_planned ?? 1} value={job?.processed ?? 0} />
        <ul>
          <li>The same waiting list and random conditions for every plan</li>
          <li>{steps[1]} · the change this solution makes</li>
          <li>{scenarios.map((name) => SCENARIO_LABEL[name] ?? name).join(', ')}</li>
        </ul>
      </div>}
      {alternatives && !running && <p className="subtle solution-next">Other options for this finding: {Object.keys(alternatives).map((key, index) =>
        <span key={key}>{index > 0 ? ' · ' : ''}<button type="button" className="text-button" disabled={disabled}
          onClick={() => onSwitch(key as SolutionKey)}>{labelFor(key as SolutionKey)}</button></span>)}</p>}
    </section>
  </section>
}

function labelFor(key: SolutionKey) {
  return key === 'staff' ? 'Add temporary counsellors' : key === 'reuse' ? 'Reuse cancelled appointments'
    : key === 'combined' ? 'Staffing and rebooking together' : 'Process requests faster'
}

function CheckBadge({ status }: { status: 'pass' | 'fail' | 'not_assessed' }) {
  return <span className={'pill test-status ' + status}>{status === 'pass' ? <Check size={12} /> :
    status === 'fail' ? <CircleAlert size={12} /> : <FileText size={12} />}
    {status === 'pass' ? 'Met' : status === 'fail' ? 'Not met' : 'Not assessed'}</span>
}

const TARGET_KEY: Record<GoalMetric, keyof Outcome> = {
  median_first_wait_days: 'final_four_week_median_days',
  p90_wait_days: 'final_four_week_p90_days',
  backlog_end: 'pending',
  overdue_rate: 'overdue_rate',
}

export function SolutionOutcome({ result, plan, info, planKey, previous, disabled, stale, onEvidence, onDraft, onCompareAll, onSwitch, onEdit, onRemoved }: {
  result: Simulation
  plan: PlanResult
  info: SolutionInfo
  planKey: SolutionKey
  previous?: Simulation | null
  disabled: boolean
  stale: boolean
  onEvidence: (ids: string[]) => void
  onDraft: (plan: PlanResult) => void
  onCompareAll: () => void
  onSwitch: (key: SolutionKey) => void
  onEdit: () => void
  onRemoved: () => void
}) {
  const before = result.baseline.outcome
  const after = plan.outcome
  const target = result.target
  const key = TARGET_KEY[target.metric]
  const tested = after[key]
  const met = tested !== null && tested <= target.value
  const verdict = verdictFor(result, plan, met)
  const failed = plan.guardrails.filter((gate) => gate.name !== 'Evidence' && gate.status !== 'pass')
  const extra = MEASURE_HEADLINE[planKey]
  const weak = plan.scenarios.filter((item) => item.target_fraction < ATTAINMENT_MINIMUM)
  const priorPlan = previous?.candidates.find((row) => row.plan.id === previous.focus_plan_id) ?? previous?.candidates[0]
  const priorKey = previous ? TARGET_KEY[previous.target.metric] : null
  const priorGoal = priorPlan && priorKey ? priorPlan.outcome[priorKey] : null
  const priorUnit = previous ? GOAL_PLAIN[previous.target.metric].unit : ''
  const goalNote = verdict === 'promising' ? ' — but not every required check passed' : ''
  return <section className="solution-outcome" aria-labelledby="solution-outcome-title" data-eligible={plan.eligible || undefined}
    data-verdict={verdict}>
    <header className="outcome-head">
      <div>
        <span className={'brief-state ' + (verdict === 'qualifies' ? 'ok' : 'hold')}>
          {verdict === 'qualifies' ? <ShieldCheck size={16} /> : <CircleAlert size={16} />}
          {VERDICT_LABEL[verdict]}</span>
        <h2 id="solution-outcome-title">Does this solution help enough?</h2>
      </div>
      <button type="button" className="text-button" onClick={() => onEvidence([...result.baseline.evidence_ids, ...plan.evidence_ids])}>
        <ReceiptText size={16} /> Show evidence</button>
    </header>
    <p className="outcome-answer">{verdict === 'qualifies'
      ? <><b>Yes.</b> {info.action} reaches the service goal and passes every required check, so it can go to local review.</>
      : verdict === 'promising'
        ? <><b>Promising, but not reliable yet.</b> The average projection reaches the goal, but the result held in only
          {plan.target_fraction >= ATTAINMENT_MINIMUM ? ' most' : ' some'} tested runs and at least one required check failed.</>
        : verdict === 'incomplete'
          ? <><b>Incomplete.</b> The run ended before the model could check every condition. The figures shown are partial.</>
          : <><b>No.</b> The average projection stays short of the service goal. This solution alone does not close the gap.</>}</p>
    <p className="subtle outcome-tested">Tested · <b>{plan.plan.label}</b> over {result.target.horizon_weeks} weeks,
      {' '}{printDate(result.projected_start)}–{printDate(result.projected_end, true)} · {plan.scenarios.map((item) => item.label).join(', ')}.</p>
    <div className="outcome-figures">
      <article><span>Typical completed wait</span>
        <p><s>{value(before.final_four_week_median_days, ' days')}</s><ArrowRight size={15} aria-hidden="true" />
          <b>{value(after.final_four_week_median_days, ' days')}</b></p>
        <small>No action → with this solution</small></article>
      <article><span>Requests still waiting</span>
        <p><s>{value(before.pending)}</s><ArrowRight size={15} aria-hidden="true" /><b>{value(after.pending)}</b></p>
        <small>At the end of the horizon</small></article>
      <article><span>{MEASURE_LABEL[extra] ?? 'Modeled outcome'}</span>
        <p><s>{value(before[extra] as number | null)}</s><ArrowRight size={15} aria-hidden="true" />
          <b>{value(after[extra] as number | null)}</b></p>
        <small>{extra === 'available_slots' ? 'Across the modeled horizon' : 'No action → with this solution'}</small></article>
      <article><span>Modeled cost</span>
        <p><b>{rupees.format(plan.plan.modeled_cost_inr)}</b></p>
        <small>Planning estimate, not a quote</small></article>
    </div>
    <div className="outcome-goal">
      <h3>Against the goal</h3>
      <p>{goalSentence(target)}.</p>
      <p>{verdict === 'insufficient' ? <b>The average projection misses this goal</b> : <b>The average projection reaches this goal</b>}
        {tested !== null ? ' (' + value(tested, ' ' + GOAL_PLAIN[target.metric].unit) + ')' : ''}{goalNote}.</p>
      <p className="subtle">A result qualifies only when the goal is reached in {Math.round(ATTAINMENT_MINIMUM * 100)}% or more
        of the runs in every tested condition.</p>
      {weak.length > 0 && <p className="outcome-attainment"><b>Where it fell short</b></p>}
      {weak.length > 0 && <ul className="outcome-attainment">
        {weak.map((item) => <li key={item.name}>{item.label} · goal reached in {number.format(item.target_fraction * 100)}% of runs</li>)}
      </ul>}
      {priorPlan && priorGoal !== null && <p className="outcome-prior"><b>Earlier test</b> · {priorPlan.plan.label} reported
        {' '}{value(priorGoal, ' ' + priorUnit)} against a goal of {previous?.target.value} {priorUnit}.
        That result stays in the decision trail below.</p>}
    </div>
    <div className="outcome-checks">
      <h3>Required checks</h3>
      <ul>{plan.guardrails.map((gate) => <li key={gate.name} className={gate.status}>
        <CheckBadge status={gate.status} /><b>{checkLabel(gate.name)}</b><span>{gate.explanation}</span></li>)}</ul>
    </div>
    <div className="outcome-next">
      <h3>{plan.eligible ? 'What happens next?' : 'What could we try next?'}</h3>
      {stale && <p className="plan-callout warning" role="status">
        These figures used the earlier goal or limits. Test the new settings before drafting or approving a decision.</p>}
      {plan.eligible ? <div className="solution-actions">
        <button type="button" className="button primary" disabled={disabled || stale} onClick={() => onDraft(plan)}>
          <FileText size={16} /> Draft the action plan <ArrowRight size={16} /></button>
        <button type="button" className="button ghost" onClick={onCompareAll}>Compare all solutions <ArrowRight size={16} /></button>
      </div> : <div className="solution-actions">
        {planKey !== 'staff' && <button type="button" className="button secondary" disabled={disabled} onClick={() => onSwitch('staff')}>
          Compare with temporary staffing</button>}
        {planKey !== 'combined' && <button type="button" className="button secondary" disabled={disabled} onClick={() => onSwitch('combined')}>
          Combine solutions</button>}
        <button type="button" className="button secondary" disabled={disabled} onClick={onEdit}>Change the goal or budget</button>
        <button type="button" className="button ghost" onClick={onCompareAll}>See all tested alternatives <ArrowRight size={16} /></button>
        <button type="button" className="text-button" onClick={onRemoved}>Clear this test</button>
      </div>}
      {failed.length > 0 && <p className="subtle">First check missed · <b>{checkLabel(failed[0].name)}</b>. {failed[0].explanation}</p>}
    </div>
    <details className="outcome-details">
      <summary>How this test was run</summary>
      <dl>
        <div><dt>Plan tested</dt><dd>{plan.plan.label} · {plan.plan.id}</dd></div>
        <div><dt>Runs</dt><dd>{plan.scenarios.reduce((sum, item) => sum + item.samples, 0)} paired runs per condition ·
          seed {result.run_meta.seed}</dd></div>
        <div><dt>Model</dt><dd>{result.run_meta.model_version} · dataset {result.run_meta.dataset_version}</dd></div>
        <div><dt>Goal reached in</dt><dd>{number.format(plan.target_fraction * 100)}% of all tested runs</dd></div>
        {plan.added_weekly_slots != null && <div><dt>Added capacity</dt><dd>{value(plan.added_weekly_slots)} scheduled slots per week on average</dd></div>}
      </dl>
    </details>
    {planKey === 'reuse' && <p className="subtle outcome-limit">The model tries to refill eligible advance cancellations with a ready student
      who is already waiting. Not every unused slot is recoverable.</p>}
  </section>
}
