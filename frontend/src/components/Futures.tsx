import { useEffect, useState } from 'react'
import { ArrowUpRight, Check, ChevronRight, CircleMinus, FlaskConical, GitFork, Play, ReceiptText, Shield, X } from 'lucide-react'
import { api, number, printDate, rupees } from '../api'
import { FutureTrajectory } from './FutureTrajectory'
import { TailComparison } from './TailComparison'
import type {
  Context, DecisionObjective, Goal, GoalMetric, Job, Outcome, Overview, PlanResult, Scenario, ScenarioName, Simulation,
} from '../types'

const METRICS: Record<GoalMetric, { label: string; unit: string }> = {
  median_first_wait_days: { label: 'Median first wait', unit: 'days' },
  p90_wait_days: { label: 'P90 first wait', unit: 'days' },
  backlog_end: { label: 'End backlog', unit: 'referrals' },
  overdue_rate: { label: 'Pending overdue share', unit: '%' },
}
const SCENARIOS: Record<ScenarioName, string> = {
  normal: 'Normal conditions', high_demand: 'Demand +20%', exams: 'Exam-period spike',
  staff_shortage: 'Two staff unavailable', combined: 'Combined demand and staffing shock', custom: 'Custom stress',
}
const DEFAULT_SCENARIOS = (Object.keys(SCENARIOS) as ScenarioName[]).filter((item) => item !== 'custom')
const OBJECTIVES: Record<DecisionObjective, string> = {
  robust: 'Most resilient',
  minimum_cost: 'Lowest qualifying cost',
  best_outcome: 'Best target outcome',
  least_added_capacity: 'Fewest added weekly slots',
}
const ACTIVE = ['queued', 'running']
const SAVED_JOB = 'afterif-comparison-job'

type Inputs = {
  metric: GoalMetric
  value: string
  weeks: string
  budget: string
  hiring: 'no_permanent' | 'any' | 'none'
  lead: string
  overtime: string
  maxStaff: string
  objective: DecisionObjective
  scenario: ScenarioName
  shockDemand: string
  shockStaff: string
  deepScenarios: ScenarioName[]
  searchDepth: 'standard' | 'deep'
  maxCandidates: string
  samples: string
  seed: string
}

function inputsFrom(context: Context | undefined, seed: number): Inputs {
  return {
    metric: context?.target?.metric ?? 'median_first_wait_days',
    value: String(context?.target?.value ?? 21),
    weeks: String(context?.target?.horizon_weeks ?? 8),
    budget: String(context?.constraints.budget_inr ?? 200000),
    hiring: context?.constraints.hiring_policy ?? 'no_permanent',
    lead: context?.constraints.max_lead_weeks?.toString() ?? '',
    overtime: context?.constraints.max_overtime_hours?.toString() ?? '',
    maxStaff: context?.constraints.max_temporary_staff?.toString() ?? '',
    objective: context?.objective ?? 'robust',
    scenario: context?.scenario.name ?? 'normal',
    shockDemand: String(context?.scenario.name === 'custom' ? context.scenario.demand_increase_pct : 20),
    shockStaff: String(context?.scenario.name === 'custom' ? context.scenario.staff_unavailable : 2),
    deepScenarios: context?.scenario.name === 'custom' ? [...DEFAULT_SCENARIOS, 'custom'] : [...DEFAULT_SCENARIOS],
    searchDepth: 'standard',
    maxCandidates: '',
    samples: '4',
    seed: String(seed),
  }
}

function spec(name: ScenarioName, form: Inputs): Scenario {
  return {
    name,
    demand_increase_pct: name === 'custom' ? Number(form.shockDemand) : 0,
    staff_unavailable: name === 'custom' ? Number(form.shockStaff) : 0,
  }
}

const quantity = (value: number | null, unit = '') => value === null ? '—' : number.format(value) + unit
const displayError = (error: unknown) => error instanceof Error ? error.message : 'The local calculation is unavailable.'
export const goalText = (goal: Goal) => METRICS[goal.metric].label + ' ≤ ' + number.format(goal.value) + ' ' + METRICS[goal.metric].unit

type FuturesProps = {
  overview: Overview
  context?: Context
  chatResultId?: string | null
  onEvidence: (ids: string[]) => void
  onDraft: (result: Simulation, plan: PlanResult) => void
  onDiscuss: (result: Simulation) => void
}

export function Futures({ overview, context, chatResultId, onEvidence, onDraft, onDiscuss }: FuturesProps) {
  const [form, setForm] = useState<Inputs>(() => inputsFrom(context, overview.dataset.seed))
  const [result, setResult] = useState<Simulation | null>(null)
  const [stale, setStale] = useState(false)
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelPending, setCancelPending] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const scope = context?.scope ?? overview.scope
  const running = !!job && ACTIVE.includes(job.status)
  const disabled = busy || running
  const activeId = job?.id
  const jobStatus = job?.status

  useEffect(() => {
    const previous = sessionStorage.getItem(SAVED_JOB)
    if (previous) {
      api<Job>('/simulations/jobs/' + previous).then(setJob).catch(() => sessionStorage.removeItem(SAVED_JOB))
    }
  }, [])

  useEffect(() => {
    let active = true
    setForm(inputsFrom(context, overview.dataset.seed))
    setStale(true)
    if (chatResultId) {
      api<Simulation>('/simulations/results/' + chatResultId).then((saved) => {
        if (active) {
          setResult(saved)
          setSelected(saved.candidates[0]?.plan.id ?? null)
          setStale(false)
        }
      }).catch((failure: unknown) => { if (active) setError(displayError(failure)) })
    }
    return () => { active = false }
  }, [context, chatResultId, overview.dataset.seed, overview.scope])

  useEffect(() => {
    if (!activeId || !jobStatus || !ACTIVE.includes(jobStatus)) return
    let active = true
    let timeout: ReturnType<typeof setTimeout>
    let failures = 0
    const poll = async () => {
      try {
        const current = await api<Job>('/simulations/jobs/' + activeId)
        if (!active) return
        failures = 0
        setJob(current)
        if (ACTIVE.includes(current.status)) timeout = setTimeout(poll, 320)
      } catch (failure) {
        if (!active) return
        failures += 1
        if (failures < 4) timeout = setTimeout(poll, 1000)
        else {
          setError(displayError(failure))
          setJob(null)
          setCancelPending(false)
        }
      }
    }
    timeout = setTimeout(poll, 320)
    return () => { active = false; clearTimeout(timeout) }
  }, [activeId, jobStatus])

  const resultId = job?.result_id
  useEffect(() => {
    if (!resultId) return
    let active = true
    api<Simulation>('/simulations/results/' + resultId).then((saved) => {
      if (active) {
        setResult(saved)
        setSelected(saved.qualifying_plan_id ?? saved.candidates[0]?.plan.id ?? null)
      }
    }).catch((failure: unknown) => { if (active) setError(displayError(failure)) })
    return () => { active = false }
  }, [resultId])

  function update<K extends keyof Inputs>(key: K, value: Inputs[K]) {
    setForm((old) => ({ ...old, [key]: value }))
    setStale(true)
  }

  async function run(mode: 'preview' | 'parallel', values = form) {
    if (disabled) return
    setError('')
    if (!values.value.trim() || !values.weeks.trim() || !values.seed.trim() ||
      (mode === 'parallel' && (!values.samples.trim() || values.deepScenarios.length < 1))) {
      setError('Enter a goal, horizon, and seed. Parallel Futures also needs scenarios and a sample count.')
      return
    }
    setBusy(true)
    setCancelPending(false)
    const payload = {
      target: { metric: values.metric, value: Number(values.value), horizon_weeks: Number(values.weeks) },
      scope,
      constraints: {
        budget_inr: values.budget ? Number(values.budget) : null,
        hiring_policy: values.hiring, max_lead_weeks: values.lead ? Number(values.lead) : null,
        max_overtime_hours: values.overtime ? Number(values.overtime) : null,
        max_temporary_staff: values.maxStaff ? Number(values.maxStaff) : null,
      },
      scenario: spec(values.scenario, values),
      objective: values.objective,
      baseline_version: overview.dataset.version,
      seed: Number(values.seed),
    }
    try {
      if (mode === 'preview') {
        const data = await api<Simulation>('/simulations/preview', { method: 'POST', body: JSON.stringify(payload) })
        setResult(data)
        setSelected(data.candidates[0]?.plan.id ?? null)
        setJob(null)
        sessionStorage.removeItem(SAVED_JOB)
      } else {
        const queued = await api<Job>('/simulations/jobs', {
          method: 'POST', body: JSON.stringify({
            ...payload, scenario_set: values.deepScenarios.map((name) => spec(name, values)),
            samples_per_plan: Number(values.samples),
            search_depth: values.searchDepth,
            max_candidates: values.maxCandidates ? Number(values.maxCandidates) : null,
          }),
        })
        setResult(null)
        setJob(queued)
        sessionStorage.setItem(SAVED_JOB, queued.id)
      }
      setStale(false)
    } catch (failure) {
      setError(displayError(failure))
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    if (!job || cancelPending) return
    setCancelPending(true)
    try {
      await api<Job>('/simulations/jobs/' + job.id + '/cancel', { method: 'POST', body: '{}' })
    } catch (failure) {
      setCancelPending(false)
      setError(displayError(failure))
    }
  }

  function breakDecision() {
    const next: Inputs = { ...form, scenario: 'custom', shockDemand: '20', shockStaff: '2',
      deepScenarios: Array.from(new Set([...form.deepScenarios, 'custom'])) as ScenarioName[] }
    setForm(next)
    setStale(true)
    void run('preview', next)
  }

  const choice = result?.candidates.find((option) => option.plan.id === selected)
  return (
    <div className="futures">
      <section className="card plan-controls">
        <div className="card-top"><div><h2>Goal and constraints</h2><p className="subtle">
          Baseline {printDate(scope.period.start)}–{printDate(scope.period.end, true)}
          {scope.excluded_department_ids.length ? ' · Excluding ' + scope.excluded_department_ids.join(', ') : ''}
          {scope.department_ids.length ? ' · ' + scope.department_ids.join(', ') : ''}
        </p></div><span className="pill"><FlaskConical size={13} /> Modeled outcomes</span></div>
        <form onSubmit={(event) => { event.preventDefault(); void run('preview') }}>
          <fieldset disabled={disabled} className="control-fieldset">
            <div className="control-grid">
              <label>Target metric<select value={form.metric} onChange={(event) => update('metric', event.target.value as GoalMetric)}>
                {Object.entries(METRICS).map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
              </select></label>
              <label>Target ({METRICS[form.metric].unit})<input type="number" min="0" max="50000" step="any" required
                value={form.value} onChange={(event) => update('value', event.target.value)} /></label>
              <label>Horizon (weeks)<input type="number" min="1" max="12" required value={form.weeks}
                onChange={(event) => update('weeks', event.target.value)} /></label>
              <label>Budget (INR)<input type="number" min="0" max="10000000" placeholder="200000" value={form.budget}
                onChange={(event) => update('budget', event.target.value)} /></label>
              <label>Hiring policy<select value={form.hiring} onChange={(event) => update('hiring', event.target.value as Inputs['hiring'])}>
                <option value="no_permanent">No permanent hiring</option><option value="none">No hiring at all</option>
                <option value="any">Allow catalogue staffing</option>
              </select></label>
              <label>Ranking objective<select value={form.objective} onChange={(event) => update('objective', event.target.value as DecisionObjective)}>
                {Object.entries(OBJECTIVES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select></label>
            </div>
            <details className="plan-settings">
              <summary>Parallel Futures settings</summary>
              <div className="scenarios" aria-label="Parallel Futures scenarios">
                {Object.entries(SCENARIOS).map(([key, label]) => {
                  const scenario = key as ScenarioName
                  return <label key={key}><input type="checkbox" checked={form.deepScenarios.includes(scenario)} onChange={(event) => {
                    update('deepScenarios', event.target.checked ? [...form.deepScenarios, scenario] :
                      form.deepScenarios.filter((item) => item !== scenario))
                  }} />{label}</label>
                })}
              </div>
              <div className="control-grid settings-grid">
                <label>Search depth<select value={form.searchDepth} onChange={(event) => {
                  const searchDepth = event.target.value as Inputs['searchDepth']
                  setForm((old) => ({ ...old, searchDepth, maxCandidates: '', samples: searchDepth === 'standard' && Number(old.samples) > 12 ? '12' : old.samples }))
                  setStale(true)
                }}><option value="standard">Standard</option><option value="deep">Deep</option></select></label>
                <label>Samples per scenario<input type="number" min="2" max={form.searchDepth === 'deep' ? 16 : 12} value={form.samples}
                  onChange={(event) => update('samples', event.target.value)} /></label>
                <label>Seed<input type="number" min="0" max="2147483647" value={form.seed}
                  onChange={(event) => update('seed', event.target.value)} /></label>
                <label>Maximum lead (weeks)<input type="number" min="0" max="12" placeholder="Optional" value={form.lead}
                  onChange={(event) => update('lead', event.target.value)} /></label>
                <label>Maximum overtime hours<input type="number" min="0" max="500" step="any" placeholder="Optional"
                  value={form.overtime} onChange={(event) => update('overtime', event.target.value)} /></label>
                <label>Temporary staffing cap<input type="number" min="0" max="20" placeholder="Optional"
                  value={form.maxStaff} onChange={(event) => update('maxStaff', event.target.value)} /></label>
                <label>Preview scenario<select value={form.scenario} onChange={(event) => update('scenario', event.target.value as ScenarioName)}>
                  {Object.entries(SCENARIOS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
                {form.searchDepth === 'deep' && <label>Candidate cap<input type="number" min="1" max="143" placeholder="Use compute budget"
                  value={form.maxCandidates} onChange={(event) => update('maxCandidates', event.target.value)} /></label>}
              </div>
            </details>
            {(form.scenario === 'custom' || form.deepScenarios.includes('custom')) && <div className="control-grid custom-fields">
              <label>Custom demand increase (%)<input type="number" min="0" max="100" step="any" value={form.shockDemand}
                onChange={(event) => update('shockDemand', event.target.value)} /></label>
              <label>Custom staff unavailable<input type="number" min="0" max="5" value={form.shockStaff}
                onChange={(event) => update('shockStaff', event.target.value)} /></label>
            </div>}
            <div className="plan-actions">
              <button className="button secondary" type="submit"><Play size={15} /> Quick preview</button>
              <button className="button primary" type="button" onClick={() => void run('parallel')}><GitFork size={16} /> Run Parallel Futures</button>
              {result && <button className="button secondary break-button" type="button" onClick={breakDecision}>
                <Shield size={16} /> Break my decision
              </button>}
            </div>
          </fieldset>
        </form>
        {error && <p className="inline-error plan-notice" role="alert">{error}</p>}
        {busy && <p className="pending" role="status"><span className="spinner" /> Starting comparison…</p>}
        {job && <div className="job" aria-live="polite">
          <div><b>{job.cache_hit ? 'Loaded matching completed run' : 'Parallel Futures · ' + job.status}</b>
            <span>{number.format(job.processed)} of {number.format(job.total_planned)} plan–future runs</span></div>
          {job.candidate_plans != null && <p className="subtle">
            {number.format(job.candidate_plans)} selected plans · {number.format(job.static_rejections ?? 0)} excluded ·
            {' '}{number.format(job.screening_futures ?? 0)} screening futures
          </p>}
          {running && <progress value={job.processed} max={job.total_planned} aria-label="Completed plan–future runs" />}
          {running && <button className="text-button" type="button" disabled={cancelPending} onClick={() => void cancel()}>
            {cancelPending ? 'Cancellation requested' : 'Cancel run'}</button>}
          {job.error && <p className="inline-error">{job.error}</p>}
        </div>}
      </section>
      {result && <FutureTrajectory result={result} selected={choice} onEvidence={onEvidence} />}
      {result && <Comparison result={result} stale={stale} choice={choice} onSelect={setSelected}
        onEvidence={onEvidence} onDraft={onDraft} onDiscuss={onDiscuss} disabled={disabled} />}
    </div>
  )
}

type ComparisonProps = {
  result: Simulation
  choice: PlanResult | undefined
  stale: boolean
  disabled: boolean
  onSelect: (id: string) => void
  onEvidence: (ids: string[]) => void
  onDraft: (result: Simulation, plan: PlanResult) => void
  onDiscuss: (result: Simulation) => void
}

function Comparison({ result, choice, stale, disabled, onSelect, onEvidence, onDraft, onDiscuss }: ComparisonProps) {
  const [all, setAll] = useState(false)
  const run = result.run_meta
  const top = result.candidates[0]
  const qualifying = result.candidates.find((item) => item.plan.id === result.qualifying_plan_id)
  const limited = all ? result.candidates : result.candidates.slice(0, 5)
  const targetField: Record<GoalMetric, keyof Outcome> = {
    median_first_wait_days: 'final_four_week_median_days', p90_wait_days: 'final_four_week_p90_days',
    backlog_end: 'pending', overdue_rate: 'overdue_rate',
  }
  const field = targetField[result.target.metric]
  const closest = result.candidates.find((item) => item.plan.id === result.closest_plan_id) ??
    result.candidates.reduce<PlanResult | undefined>((best, item) => {
    const value = item.outcome[field]
    if (value === null) return best
    const previous = best?.outcome[field]
    return previous == null || value < previous ? item : best
  }, undefined)
  return <>
    <section className="card comparison">
      <div className="card-top">
        <div><h2>Intervention comparison</h2><p className="subtle">{goalText(result.target)} · {result.target.horizon_weeks} weeks ·
          {' '}{printDate(result.projected_start)}–{printDate(result.projected_end, true)}</p></div>
        <span className="pill">{run.mode === 'preview' ? 'Quick preview' : run.search_depth === 'deep' ? 'Deep search' : 'Standard search'}</span>
      </div>
      {stale && <p className="plan-callout warning" role="status">These results use earlier inputs. Run a new comparison to apply your changes.</p>}
      <p className="plan-callout">
        {qualifying ? <><Check size={16} /><span><b>{qualifying.plan.label}</b> passed the operational gates and independent seed check.</span></> :
          <><CircleMinus size={16} /><span>{top ? (run.mode === 'preview' ?
            top.target_fraction ? 'At least one option reached the guarded goal in this preview. Approval requires a stress-tested result.' :
              'The tested options fell short of the guarded goal in this preview.' :
            'The tested options fell short of full qualification for local approval.') :
            'The current constraints exclude all interventions in the catalogue.'}</span></>}
      </p>
      <div className="run-facts">
        <span>Objective · <b>{OBJECTIVES[result.objective ?? 'robust']}</b></span>
        <span><b>{number.format(run.actual_runs)}</b> actual runs</span><span><b>{run.futures}</b> paired futures</span>
        <span><b>{run.candidates_tested}</b> tested · {result.rejected.length} excluded · {run.feasible_untested} untested</span>
        <span>Seed <b>{run.seed}</b></span><span><b>{number.format(run.elapsed_ms)}</b> ms</span>
        {run.max_referrals_per_future != null && <span>Largest future · <b>{number.format(run.max_referrals_per_future)}</b> modeled journeys</span>}
      </div>
      {!qualifying && closest && <p className="subtle">
        Closest tested outcome · {closest.plan.label}
        {' '}({quantity(closest.outcome[field], ' ' + METRICS[result.target.metric].unit)})
        {' '}<button className="text-button" onClick={() => onEvidence(closest.evidence_ids)} aria-label="Open proof for the lowest modeled outcome">
          <ReceiptText size={14} /> Proof
        </button>
      </p>}
      {run.status === 'partial' && <p className="plan-callout warning">The run reached its time budget. This comparison is partial.</p>}
      {result.reverse && <div className="rewind">
        <div><b>Throughput required</b><p>{number.format(result.reverse.required_weekly)} visits per week under steady flows ·
          {' '}{number.format(result.reverse.additional_weekly)} above recent throughput</p></div>
        <button className="text-button" onClick={() => result.reverse && onEvidence(result.reverse.evidence_ids)}>
          <ReceiptText size={16} /> Proof
        </button>
      </div>}
      <div className="table-scroll"><table>
        <caption className="sr-only">Baseline and tested plans across the same futures</caption>
        <thead><tr><th scope="col">Option</th><th scope="col">Final median</th><th scope="col">P90 wait</th>
          <th scope="col">Pending</th><th scope="col">Pending &gt;21d</th><th scope="col">Guarded goal</th>
          <th scope="col">Modeled cost</th><th scope="col"><span className="sr-only">Details</span></th></tr></thead>
        <tbody>{[result.baseline, ...limited].map((item, index) => (
          <tr key={item.plan.id} className={item.plan.id === choice?.plan.id ? 'selected-plan' : ''}>
            <th scope="row">{item.plan.label}{index === 0 && <small className="table-label">Baseline</small>}
              {item.eligible && <small className="table-label">Approval eligible</small>}</th>
            <td>{quantity(item.outcome.final_four_week_median_days, ' d')}</td><td>{quantity(item.outcome.p90_wait_days, ' d')}</td>
            <td>{quantity(item.outcome.pending)}</td><td>{quantity(item.outcome.pending_over_21)}</td>
            <td>{quantity(item.target_fraction * 100, '%')}</td><td>{rupees.format(item.plan.modeled_cost_inr)}</td>
            <td>{index === 0 ? <button className="icon-button" aria-label="Open baseline evidence" onClick={() => onEvidence(item.evidence_ids)}>
              <ReceiptText size={16} />
            </button> : <button className="text-button" aria-label={'Inspect ' + item.plan.label}
              onClick={() => onSelect(item.plan.id)}>Inspect<ChevronRight size={13} /></button>}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {result.candidates.length > 5 && <button className="text-button comparison-link" onClick={() => setAll(!all)}>
        {all ? 'Show top five options' : 'Show all tested options'}
      </button>}
      {result.rejected.length > 0 && <details className="comparison-details"><summary>Excluded combinations</summary>
        <ul>{result.rejected.map(({ plan, reasons }) => <li key={plan.id}><b>{plan.label}</b> · {reasons.join(' ')}</li>)}</ul>
      </details>}
      <details className="comparison-details"><summary>Run assumptions and validation</summary>
        <p>{result.validation}</p>
        <ul>{result.assumptions.map((item) => <li key={item}>{item}</li>)}</ul>
        <code>{run.model_version} · {run.dataset_version} · {run.input_hash}</code>
      </details>
      <button className="button secondary discuss-button" onClick={() => onDiscuss(result)} disabled={disabled}>
        Ask about this comparison <ArrowUpRight size={15} />
      </button>
    </section>
    {choice && <CrashTest result={result} option={choice} onEvidence={onEvidence}
      onDraft={() => onDraft(result, choice)} disabled={disabled || stale} />}
  </>
}

export function TestStatus({ status }: { status: 'pass' | 'fail' | 'not_assessed' }) {
  const Icon = status === 'pass' ? Check : status === 'fail' ? X : CircleMinus
  return <span className={'pill test-status ' + status}><Icon size={13} />
    {status === 'pass' ? 'Pass' : status === 'fail' ? 'Fail' : 'Not assessed'}</span>
}

const TAIL_ROWS: { key: keyof Outcome; label: string; unit: string }[] = [
  { key: 'mean_wait_days', label: 'Mean wait', unit: ' d' },
  { key: 'median_wait_days', label: 'Median wait', unit: ' d' },
  { key: 'p90_wait_days', label: 'P90 wait', unit: ' d' },
  { key: 'completed_over_21', label: 'First visits over 21 days', unit: '' },
  { key: 'pending_p90_days', label: 'P90 pending age', unit: ' d' },
  { key: 'completion_rate', label: 'Completion rate', unit: '%' },
  { key: 'utilization_pct', label: 'Shared slot utilization', unit: '%' },
]

function CrashTest({ result, option, onEvidence, onDraft, disabled }: {
  result: Simulation; option: PlanResult; onEvidence: (ids: string[]) => void; onDraft: () => void; disabled: boolean
}) {
  const [low, high] = option.final_median_band
  return <section className="card comparison crash">
    <div className="card-top"><div><h2>CrashTest</h2><p className="subtle">{option.plan.label}</p></div>
      <button className="text-button chart-proof" onClick={() => onEvidence(option.evidence_ids)}><ReceiptText size={16} /> Proof</button>
    </div>
    <div className="rail-grid">{option.guardrails.map((gate) => (
      <article key={gate.name} className={'rail ' + gate.status}>
        <h3>{gate.name}</h3><TestStatus status={gate.status} />
        <p>{gate.explanation}</p><small>{gate.threshold}</small>
      </article>
    ))}</div>
    {option.added_weekly_slots != null && <p className="subtle capacity-context">
      Modeled added scheduled capacity · {quantity(option.added_weekly_slots)} slots per week on average
    </p>}
    <TailComparison result={result} option={option} onEvidence={onEvidence} />
    <div className="crash-grid">
      <section>
        <h3>Waits and access across the horizon</h3>
        <table><thead><tr><th scope="col">Measure</th><th scope="col">Baseline</th><th scope="col">Plan</th></tr></thead>
          <tbody>{TAIL_ROWS.map(({ key, label, unit }) => <tr key={key}><th scope="row">{label}</th>
            <td>{quantity(result.baseline.outcome[key], unit)}</td><td>{quantity(option.outcome[key], unit)}</td></tr>)}</tbody>
        </table>
      </section>
      <section>
        <h3>Guarded goal by scenario</h3>
        {low !== null && high !== null && <p className="subtle">Sampled final median P10–P90 · {quantity(low)}–{quantity(high)} days</p>}
        <table><thead><tr><th scope="col">Scenario</th><th scope="col">Target hits</th><th scope="col">Pending &gt;21d</th></tr></thead>
          <tbody>{option.scenarios.map((item, index) => <tr key={item.name}><th scope="row">
            {item.label}<small className="table-label">{item.samples} paired sample{item.samples === 1 ? '' : 's'}</small></th>
            <td>{quantity(result.baseline.scenarios[index].target_fraction * 100, '%')} → {quantity(item.target_fraction * 100, '%')}</td>
            <td>{quantity(result.baseline.scenarios[index].outcome.pending_over_21)} → {quantity(item.outcome.pending_over_21)}</td></tr>)}</tbody>
        </table>
        <p className="subtle">Baseline → plan across the same scenario.</p>
      </section>
    </div>
    <details className="comparison-details"><summary>Department access checks</summary>
      <div className="table-scroll"><table><thead><tr><th scope="col">Source department</th><th scope="col">Check</th>
        <th scope="col">Paired P90</th><th scope="col">Max P90 increase</th><th scope="col">Max completion drop</th><th scope="col">Max overdue increase</th>
      </tr></thead><tbody>{option.cohorts.map((item) => <tr key={item.department} className={item.status === 'fail' ? 'cohort-risk' : ''}>
        <th scope="row">{item.label}</th><td><TestStatus status={item.status} /></td>
        <td>{quantity(item.baseline_p90_days ?? null, ' d')} → {quantity(item.plan_p90_days ?? null, ' d')}</td>
        <td>{quantity(item.largest_p90_increase_days, ' d')}</td>
        <td>{quantity(item.largest_completion_drop_pp, ' pp')}</td><td>{quantity(item.largest_overdue_increase_pp, ' pp')}</td>
      </tr>)}</tbody></table></div>
    </details>
    <div className="crash-footer"><button className="button secondary" onClick={onDraft} disabled={disabled}>Draft action plan<ArrowUpRight size={15} /></button>
      <span className="subtle">{option.eligible ? 'Eligible for local approval' : 'Review draft · approval gates pending'}</span>
    </div>
  </section>
}
