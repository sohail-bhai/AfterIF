import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleMinus, GitFork, Play, ReceiptText, Shield, X } from 'lucide-react'
import { api, number, printDate, rupees } from '../api'
import { FutureTrajectory } from './FutureTrajectory'
import { TailComparison } from './TailComparison'
import { DecisionBrief } from './DecisionBrief'
import { LabPlayback } from './LabPlayback'
import { preferredPlan, type ReviewTransfer, type ReviewView } from './labModel'
import type {
  Context, DecisionObjective, Department, Goal, GoalMetric, Job, Outcome, Overview, PlanResult, Scenario, ScenarioName, Scope, Simulation,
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
const DEFAULT_SCENARIOS: ScenarioName[] = ['normal', 'high_demand']
const OBJECTIVES: Record<DecisionObjective, string> = {
  robust: 'Most resilient',
  minimum_cost: 'Lowest qualifying cost',
  best_outcome: 'Best target outcome',
  least_added_capacity: 'Fewest added weekly slots',
}
const ACTIVE = ['queued', 'running']
export const SAVED_JOB = 'afterif-comparison-job'
export const SAVED_SUBMISSION = 'afterif-comparison-input'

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
    value: String(context?.target?.value ?? 20),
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

type RunMode = 'preview' | 'parallel'
type Submission = { id: string; context: string; form: Inputs; key: string }

function payloadFor(form: Inputs, scope: Scope, version: string, mode: RunMode) {
  return {
    target: { metric: form.metric, value: Number(form.value), horizon_weeks: Number(form.weeks) },
    scope,
    constraints: {
      budget_inr: form.budget ? Number(form.budget) : null,
      hiring_policy: form.hiring, max_lead_weeks: form.lead ? Number(form.lead) : null,
      max_overtime_hours: form.overtime ? Number(form.overtime) : null,
      max_temporary_staff: form.maxStaff ? Number(form.maxStaff) : null,
    },
    scenario: spec(form.scenario, form),
    objective: form.objective,
    baseline_version: version,
    seed: Number(form.seed),
    ...(mode === 'parallel' ? {
      scenario_set: form.deepScenarios.map((name) => spec(name, form)),
      samples_per_plan: Number(form.samples),
      search_depth: form.searchDepth,
      max_candidates: form.maxCandidates ? Number(form.maxCandidates) : null,
    } : {}),
  }
}

const quantity = (value: number | null, unit = '') => value === null ? '—' : number.format(value) + unit
const displayError = (error: unknown) => error instanceof Error ? error.message : 'The local calculation is unavailable.'
export const goalText = (goal: Goal) => METRICS[goal.metric].label + ' ≤ ' + number.format(goal.value) + ' ' + METRICS[goal.metric].unit

type FuturesProps = {
  overview: Overview
  departments: Department[]
  active: boolean
  context?: Context
  chatResultId?: string | null
  originQuestion?: string
  onReturn: () => void
  onEvidence: (ids: string[]) => void
  onDraft: (result: Simulation, plan: PlanResult) => void
  onDiscuss: (result: Simulation) => void
  onBusyChange: (busy: boolean) => void
}

export function Futures({ overview, departments, active, context, chatResultId, originQuestion, onReturn, onEvidence, onDraft, onDiscuss, onBusyChange }: FuturesProps) {
  const [form, setForm] = useState<Inputs>(() => inputsFrom(context, overview.dataset.seed))
  const [result, setResult] = useState<Simulation | null>(null)
  const [resultKey, setResultKey] = useState<string | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [busy, setBusy] = useState(false)
  const [cancelPending, setCancelPending] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [reviewView, setReviewView] = useState<'brief' | 'crash'>('brief')
  const [playback, setPlayback] = useState<string | null>(null)
  const scope = context?.scope ?? overview.scope
  const version = overview.dataset.version
  const contextKey = JSON.stringify([context ?? null, scope, version])
  const previousContext = useRef(contextKey)
  const submission = useRef<Submission | null>(null)
  const initiatedJob = useRef<string | null>(null)
  const appliedChat = useRef<string | null>(null)
  const runRevision = useRef(0)
  const reportRef = useRef<HTMLDivElement>(null)
  const labRef = useRef<HTMLDivElement>(null)
  const running = !!job && ACTIVE.includes(job.status)
  const disabled = busy || running
  const activeId = job?.id
  const jobStatus = job?.status
  const stale = result && resultKey !== JSON.stringify(payloadFor(form, scope, version, result.run_meta.mode))

  useEffect(() => { onBusyChange(disabled) }, [disabled, onBusyChange])

  useEffect(() => {
    const previous = sessionStorage.getItem(SAVED_JOB)
    if (previous) {
      try {
        const stored = JSON.parse(sessionStorage.getItem(SAVED_SUBMISSION) ?? 'null') as Submission | null
        if (stored?.id === previous) {
          submission.current = stored
          if (stored.context === previousContext.current) setForm(stored.form)
        }
      } catch {
        sessionStorage.removeItem(SAVED_SUBMISSION)
      }
      const revision = runRevision.current
      api<Job>('/simulations/jobs/' + previous).then((saved) => {
        if (revision === runRevision.current) setJob(saved)
      }).catch(() => {
        sessionStorage.removeItem(SAVED_JOB)
        sessionStorage.removeItem(SAVED_SUBMISSION)
      })
    }
  }, [])

  useEffect(() => {
    if (previousContext.current === contextKey) return
    previousContext.current = contextKey
    if (submission.current?.context === contextKey) {
      setForm(submission.current.form)
      return
    }
    const next = inputsFrom(context, overview.dataset.seed)
    setForm((old) => ({
      ...next, searchDepth: old.searchDepth, samples: old.samples, seed: old.seed, maxCandidates: old.maxCandidates,
      deepScenarios: next.scenario !== 'normal'
        ? Array.from(new Set([...old.deepScenarios, next.scenario])) : old.deepScenarios,
    }))
  }, [context, contextKey, overview.dataset.seed])

  useEffect(() => {
    if (!active || !chatResultId || appliedChat.current === chatResultId || running || busy) return
    if (chatResultId === result?.id || (result?.run_meta.mode === 'parallel' && submission.current?.context === contextKey)) {
      appliedChat.current = chatResultId
      return
    }
    const controller = new AbortController()
    const revision = runRevision.current
    api<Simulation>('/simulations/results/' + chatResultId, { signal: controller.signal }).then((saved) => {
      if (controller.signal.aborted || revision !== runRevision.current) return
      const savedContext = saved.planning_context ?? context
      const actual = inputsFrom(savedContext, saved.run_meta.seed)
      if (saved.run_meta.mode === 'parallel') {
        actual.deepScenarios = saved.baseline.scenarios.map((item) => item.name)
        actual.samples = String(saved.baseline.scenarios[0]?.samples ?? 4)
        actual.searchDepth = saved.run_meta.search_depth === 'deep' ? 'deep' : 'standard'
      }
      appliedChat.current = chatResultId
      initiatedJob.current = null
      setResult(saved)
      setPlayback(null)
      setSelected(preferredPlan(saved)?.plan.id ?? null)
      setResultKey(savedContext
        ? JSON.stringify(payloadFor(actual, savedContext.scope, savedContext.baseline_version, saved.run_meta.mode))
        : null)
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(displayError(failure)) })
    return () => controller.abort()
  }, [active, busy, chatResultId, context, contextKey, result?.id, result?.run_meta.mode, running])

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
    const revision = runRevision.current
    api<Simulation>('/simulations/results/' + resultId).then((saved) => {
      if (active && revision === runRevision.current && (appliedChat.current == null || initiatedJob.current === activeId)) {
        const matching = submission.current
        setResult(saved)
        setSelected(preferredPlan(saved)?.plan.id ?? null)
        setResultKey(matching && matching.id === activeId ? matching.key : null)
        setPlayback(initiatedJob.current === activeId ? saved.id : null)
      }
    }).catch((failure: unknown) => { if (active) setError(displayError(failure)) })
    return () => { active = false }
  }, [activeId, resultId])

  function update<K extends keyof Inputs>(key: K, value: Inputs[K]) {
    setForm((old) => ({ ...old, [key]: value }))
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
    setReviewView('brief')
    appliedChat.current = chatResultId ?? null
    runRevision.current += 1
    const payload = payloadFor(values, scope, version, mode)
    const key = JSON.stringify(payload)
    try {
      if (mode === 'preview') {
        const data = await api<Simulation>('/simulations/preview', { method: 'POST', body: key })
        setResult(data)
        setSelected(preferredPlan(data)?.plan.id ?? null)
        setResultKey(key)
        setPlayback(null)
        setJob(null)
        sessionStorage.removeItem(SAVED_JOB)
        sessionStorage.removeItem(SAVED_SUBMISSION)
      } else {
        const queued = await api<Job>('/simulations/jobs', { method: 'POST', body: key })
        const submitted = { id: queued.id, context: contextKey, form: values, key }
        submission.current = submitted
        initiatedJob.current = queued.id
        setResult(null)
        setJob(queued)
        sessionStorage.setItem(SAVED_JOB, queued.id)
        sessionStorage.setItem(SAVED_SUBMISSION, JSON.stringify(submitted))
        labRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
      }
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
    void run('preview', next)
  }

  function showReport(view: ReviewView, transfer?: ReviewTransfer) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const reveal = () => {
      transfer?.closeLab()
      if (transfer) setSelected(transfer.planId)
      setReviewView(view)
    }
    const focusReport = (behavior: ScrollBehavior) => {
      reportRef.current?.scrollIntoView({ block: 'start', behavior })
      reportRef.current?.focus({ preventScroll: true })
    }
    const source = transfer?.sourceTitle
    if (transfer && source && !reduced && typeof document.startViewTransition === 'function') {
      source.style.viewTransitionName = 'selected-plan'
      let destination: HTMLElement | null = null
      const transition = document.startViewTransition(() => {
        source.style.viewTransitionName = ''
        flushSync(reveal)
        destination = reportRef.current?.querySelector(view === 'crash' ? '[data-crash-title]' : '[data-brief-title]') ?? null
        if (destination) destination.style.viewTransitionName = 'selected-plan'
        focusReport('instant')
      })
      void transition.ready.catch(() => {})
      const clear = () => { if (destination) destination.style.viewTransitionName = '' }
      void transition.finished.then(clear, clear)
      return
    }
    reveal()
    requestAnimationFrame(() => focusReport(reduced ? 'instant' : 'smooth'))
  }

  const choice = result?.candidates.find((option) => option.plan.id === selected)
  return (
    <div className="futures">
      {originQuestion && <div className="planning-origin">
        <button type="button" className="text-button" onClick={onReturn}><ArrowLeft size={16} /> Return to investigation</button>
        <span title={originQuestion}>{originQuestion}</span>
      </div>}
      <div className="lab-layout">
      <section className="card plan-controls">
        <div className="plan-header"><h2>Goal and constraints</h2><p className="subtle">
          {printDate(scope.period.start)}–{printDate(scope.period.end, true)} baseline
          {scope.excluded_department_ids.length ? ' · Excluding ' + scope.excluded_department_ids.join(', ') : ''}
          {scope.department_ids.length ? ' · ' + scope.department_ids.join(', ') : ''}
        </p></div>
        <form onSubmit={(event) => { event.preventDefault(); void run('parallel') }}>
          <fieldset disabled={disabled} className="control-fieldset">
            <div className="goal-bar">
            <div className="control-grid goal-fields">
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
                  <option value="no_permanent">No permanent hiring</option><option value="none">No additional staffing</option>
                <option value="any">Allow catalogue staffing</option>
              </select></label>
            </div>
            <button className="button primary explore-button" type="submit"><GitFork size={17} /> Explore Futures <ArrowRight size={17} /></button>
            </div>
            <div className="selected-scenarios"><Shield size={15} />
              <span>{form.deepScenarios.length > 0 ? form.deepScenarios.map((name) => SCENARIOS[name]).join(' · ') : 'Choose a scenario in advanced settings'}</span>
            </div>
            <div className="plan-actions">
              <button className="button secondary" type="button" onClick={() => void run('preview')}><Play size={15} /> Quick preview</button>
              {result && <button className="button secondary break-button" type="button" onClick={breakDecision}>
                <Shield size={16} /> Break my decision
              </button>}
            </div>
            <details className="plan-settings">
              <summary>Advanced settings</summary>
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
                <label>Ranking objective<select value={form.objective} onChange={(event) => update('objective', event.target.value as DecisionObjective)}>
                  {Object.entries(OBJECTIVES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select></label>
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
      <div className="lab-anchor" ref={labRef}>
        <LabPlayback departments={departments} result={result} job={job} busy={busy}
          active={active} autoPlay={active && !!result && playback === result.id}
          onReview={showReport} />
      </div>
      </div>
      {result && <div className="review-workspace" ref={reportRef} tabIndex={-1} aria-label="Review simulation results">
        {stale && <p className="plan-callout warning" role="status">These results use earlier inputs. Explore Futures again to apply your changes.</p>}
        <div className="review-switch" role="group" aria-label="Result views">
          {choice && <button type="button" aria-pressed={reviewView === 'crash'} onClick={() => showReport('crash')}><Shield size={16} /> CrashTest</button>}
          <button type="button" aria-pressed={reviewView === 'brief' || !choice} onClick={() => showReport('brief')}><Check size={16} /> Decision brief</button>
        </div>
        {reviewView === 'crash' && choice ? <CrashTest result={result} option={choice} onEvidence={onEvidence} /> :
          <DecisionBrief result={result} overview={overview} option={choice} disabled={disabled || !!stale} onEvidence={onEvidence}
            onDraft={(option) => onDraft(result, option)} onDiscuss={() => onDiscuss(result)} />}
        <details className="card technical-results">
          <summary>Technical results</summary>
          <div>
            <FutureTrajectory result={result} selected={choice} onEvidence={onEvidence} />
            <Comparison result={result} choice={choice} onSelect={(id) => { setSelected(id); showReport('crash') }} onEvidence={onEvidence} />
          </div>
        </details>
      </div>}
    </div>
  )
}

type ComparisonProps = {
  result: Simulation
  choice: PlanResult | undefined
  onSelect: (id: string) => void
  onEvidence: (ids: string[]) => void
}

function Comparison({ result, choice, onSelect, onEvidence }: ComparisonProps) {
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
  return <section className="card comparison">
      <div className="card-top">
        <div><h2>Intervention comparison</h2><p className="subtle">{goalText(result.target)} · {result.target.horizon_weeks} weeks ·
          {' '}{printDate(result.projected_start)}–{printDate(result.projected_end, true)}</p></div>
        <span className="pill">{run.mode === 'preview' ? 'Quick preview' : run.search_depth === 'deep' ? 'Deep search' : 'Standard search'}</span>
      </div>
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
    </section>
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

function CrashTest({ result, option, onEvidence }: {
  result: Simulation; option: PlanResult; onEvidence: (ids: string[]) => void
}) {
  const [low, high] = option.final_median_band
  const affected = option.cohorts.filter((cohort) => cohort.status === 'fail')
  const missing = option.cohorts.filter((cohort) => cohort.status === 'not_assessed')
  return <section className="card comparison crash" aria-label="CrashTest results">
    <div className="card-top"><div><h2>CrashTest</h2><p className="subtle" data-crash-title>{option.plan.label}</p></div>
      <button className="text-button chart-proof" onClick={() => onEvidence(option.evidence_ids)}><ReceiptText size={16} /> Proof</button>
    </div>
    <TailComparison result={result} option={option} onEvidence={onEvidence} />
    {(affected.length > 0 || missing.length > 0) && <div className="cohort-alerts">
      {affected.length > 0 && <p><b>Access threshold exceeded</b> {affected.map((cohort) => cohort.label).join(', ')}</p>}
      {missing.length > 0 && <p><b>Insufficient matched evidence</b> {missing.map((cohort) => cohort.label).join(', ')}</p>}
    </div>}
    <details className="comparison-details crash-guardrails"><summary>Guardrails and access checks</summary>
    <div className="rail-grid">{option.guardrails.map((gate) => (
      <article key={gate.name} className={'rail ' + gate.status}>
        <h3>{gate.name}</h3><TestStatus status={gate.status} />
        <p>{gate.explanation}</p><small>{gate.threshold}</small>
      </article>
    ))}</div></details>
    {option.added_weekly_slots != null && <p className="subtle capacity-context">
      Modeled added scheduled capacity · {quantity(option.added_weekly_slots)} slots per week on average
    </p>}
    <details className="comparison-details crash-metrics"><summary>Metrics by scenario</summary>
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
    </details>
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
  </section>
}
