import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, ArrowRight, Check, ChevronRight, CircleMinus, Play, ReceiptText, Shield, X } from 'lucide-react'
import { api, number, printDate, rupees } from '../api'
import { BrandMark } from './BrandMark'
import { campusThumbnail } from './campus/site'
import { FutureTrajectory } from './FutureTrajectory'
import { TailComparison } from './TailComparison'
import { GOAL_PLAIN, TARGET_OUTCOME, VERDICT_LABEL, focusFor, matches, planFor, solution, type Solution } from './solutions'
import { SolutionJourney, SolutionOutcome, type SolutionSetup } from './SolutionJourney'
import { TrailOutcome } from './TrailOutcome'
import { trailDifferences, trailItemFor, type TrailItem, type TrailSetup } from './trail'
import { InterventionWindow } from './InterventionWindow'
import { DecisionBrief } from './DecisionBrief'
import { ChallengeComparison, ChallengeEditor, type Assumption, type AssumptionChange, type AssumptionOption, type ChallengeSource } from './DecisionChallenge'
import { DecisionTools } from './DecisionTools'
import { PlanningPanel } from './PlanningPanel'
import { effectiveBudget, frontierMetrics, MAX_BUDGET_INR } from './DecisionFrontier'
import { LabPlayback } from './LabPlayback'
import { checkLabel, preferredPlan, shareLayout, type ReviewTransfer, type ReviewView } from './labModel'
import type {
  Context, DecisionObjective, Department, Goal, GoalMetric, Job, Outcome, Overview, Plan, PlanFocus, PlanResult, RescueOption, Scenario, ScenarioName, Scope, Signal, Simulation,
} from '../types'

const METRICS: Record<GoalMetric, { label: string; unit: string; help: string }> = {
  median_first_wait_days: { label: 'Typical first-appointment wait', unit: 'days', help: 'This is the middle completed wait among students who attended a first appointment. It is not a guarantee for every student.' },
  p90_wait_days: { label: 'Wait for the students who waited longest', unit: 'days', help: 'About nine in ten completed first visits started within this wait. The remaining students waited longer.' },
  backlog_end: { label: 'Requests still waiting', unit: 'referrals', help: 'This counts students still waiting at the end of the test period.' },
  overdue_rate: { label: 'Share waiting over three weeks', unit: '%', help: 'The model divides the number still waiting over 21 days by all starting and new referrals in scope.' },
}
const SHORT_LABEL: Record<GoalMetric, string> = {
  median_first_wait_days: 'Typical wait', p90_wait_days: 'Longest waits',
  backlog_end: 'Still waiting', overdue_rate: 'Waiting over 3 weeks',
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
export const SAVED_PLAN = 'afterif-planning-plan'

function focusSection(element: HTMLElement | null | undefined) {
  element?.scrollIntoView({ block: 'start', behavior: 'instant' })
  element?.focus({ preventScroll: true })
}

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
    budget: context?.target
      ? (context.constraints.budget_inr != null ? String(context.constraints.budget_inr) : '')
      : String(context?.constraints.budget_inr ?? 200000),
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
type Submission = {
  id: string; context: string; form: Inputs; key: string; challenge?: ChallengeSource; focus?: PlanFocus
  solution?: Solution; problem?: string
}
type TrailRef = {
  id: string; key: string | null; label: string; verdict: TrailItem['verdict']; planId?: string
  solution?: Solution; problem?: string; setup?: TrailSetup
}
type SavedPlan = {
  version: string
  context: string
  mode: 'compare' | 'solution'
  staff: string
  form: Inputs
  trail: TrailRef[]
  result?: { id: string; key: string | null }
}

/** Restore only work that belongs to the dataset now loaded on this screen. */
function readSavedPlan(version: string): SavedPlan | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SAVED_PLAN) ?? 'null') as SavedPlan | null
    if (!saved || saved.version !== version || !saved.form || typeof saved.form.value !== 'string' ||
      typeof saved.form.weeks !== 'string' || !Array.isArray(saved.form.deepScenarios) ||
      !Array.isArray(saved.trail) || (saved.mode !== 'compare' && saved.mode !== 'solution')) return null
    return saved
  } catch {
    return null
  }
}
type ChallengeRun = { source: ChallengeSource; previous?: Simulation; referenceError?: boolean; key: string }

function payloadFor(form: Inputs, scope: Scope, version: string, mode: RunMode, focus?: PlanFocus) {
  return {
    target: { metric: form.metric, value: Number(form.value), horizon_weeks: Number(form.weeks) },
    scope,
    ...(focus ? { focus } : {}),
    constraints: {
      budget_inr: form.budget.trim() === '' ? null : Number(form.budget),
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
const assumptionNumber = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 20 })
export const goalText = (goal: Goal) => METRICS[goal.metric].label + ' ≤ ' + number.format(goal.value) + ' ' + METRICS[goal.metric].unit

function challengeOptions(form: Inputs): AssumptionOption[] {
  const budget = form.budget.trim() === '' ? null : Number(form.budget)
  const custom = form.deepScenarios.includes('custom')
  const demand = custom ? Number(form.shockDemand) : 0
  const shortage = custom ? Number(form.shockStaff) : 0
  const goal = Number(form.value)
  const formatGoal = (value: number) => assumptionNumber.format(value) + ' ' + METRICS[form.metric].unit
  const formatDemand = (value: number) => '+' + assumptionNumber.format(value) + '%'
  const formatShortage = (value: number) => number.format(value) + ' staff unavailable'
  return [
    { id: 'budget', action: 'Reduce the available budget', label: 'Budget', before: budget === null ? 'No cap' : rupees.format(budget),
      reason: 'A lower cap can rule out plans that passed the first time.', unavailable: budget === 0,
      field: { label: 'New budget (₹)', initial: budget === null ? 150000 : Math.floor(budget * .75), min: 0,
        max: budget === null ? MAX_BUDGET_INR : budget - 1, step: 1, format: rupees.format } },
    { id: 'staffing', action: 'Prohibit additional staffing', label: 'Staffing rule',
      before: form.hiring === 'any' ? 'Staffing changes allowed' : form.hiring === 'none' ? 'No additional staffing' : 'No permanent hiring',
      replacement: 'No additional staffing', unavailable: form.hiring === 'none',
      reason: 'Plans that rely on temporary staff will be ruled out before testing.' },
    { id: 'demand', action: 'Increase referral demand', label: 'Custom demand increase',
      before: custom ? formatDemand(demand) : 'No custom case', unavailable: demand >= 100,
      reason: 'Test a custom increase in referrals while keeping the named conditions already selected.',
      field: { label: 'Demand increase (%)', initial: Math.min(100, Math.max(40, demand + 10)), min: demand, max: 100,
        strict: 'min', step: 'any', format: formatDemand } },
    { id: 'shortage', action: 'Introduce a staff shortage', label: 'Custom staff shortage',
      before: custom ? formatShortage(shortage) : 'No custom case', unavailable: shortage >= 5,
      reason: 'Test fewer existing staff on duty. Any limits on temporary hiring still apply.',
      field: { label: 'Staff unavailable', initial: Math.min(5, Math.max(2, shortage + 1)), min: shortage + 1, max: 5,
        step: 1, format: formatShortage } },
    { id: 'goal', action: 'Set a more ambitious goal', label: METRICS[form.metric].label, before: formatGoal(goal), unavailable: goal === 0,
      reason: 'Keep the service limits and deadline, and test which plans meet this tighter goal.',
      field: { label: 'New target (' + METRICS[form.metric].unit + ')', initial: Math.floor(goal / 2), min: 0, max: goal,
        strict: 'max', step: form.metric === 'backlog_end' ? 1 : 'any', format: formatGoal } },
  ]
}

function changeAssumption(form: Inputs, id: Assumption, value: string): Inputs {
  if (id === 'budget') return { ...form, budget: value }
  if (id === 'staffing') return { ...form, hiring: 'none' }
  if (id === 'goal') return { ...form, value }
  const custom = form.deepScenarios.includes('custom')
  return { ...form, deepScenarios: custom ? form.deepScenarios : [...form.deepScenarios, 'custom'],
    shockDemand: id === 'demand' ? value : custom ? form.shockDemand : '0',
    shockStaff: id === 'shortage' ? value : custom ? form.shockStaff : '0' }
}

function settingsChange(previous: Simulation, next: Inputs): AssumptionChange {
  const oldBudget = previous.planning_context?.constraints.budget_inr
  const oldBudgetStr = oldBudget !== null && oldBudget !== undefined ? String(oldBudget) : ''
  const nextBudgetStr = next.budget.trim()
  const nextBudgetLabel = nextBudgetStr === '' ? 'No cap' : rupees.format(Number(nextBudgetStr))
  const oldBudgetLabel = oldBudget != null ? rupees.format(oldBudget) : 'No cap'
  const oldGoal = String(previous.target.value)
  const oldWeeks = String(previous.target.horizon_weeks)
  const oldHiring = previous.planning_context?.constraints.hiring_policy ?? 'no_permanent'
  const changed: string[] = []
  if (nextBudgetStr !== oldBudgetStr) changed.push('budget')
  if (next.value !== oldGoal || next.metric !== previous.target.metric) changed.push('goal')
  if (next.weeks !== oldWeeks) changed.push('horizon')
  if (next.hiring !== oldHiring) changed.push('staffing rule')
  if (changed.length === 1 && changed[0] === 'budget') {
    return { label: 'Budget', before: oldBudgetLabel, after: nextBudgetLabel }
  }
  if (changed.length === 1 && changed[0] === 'goal') {
    return {
      label: METRICS[next.metric].label,
      before: oldGoal + ' ' + METRICS[previous.target.metric].unit,
      after: next.value + ' ' + METRICS[next.metric].unit,
    }
  }
  return {
    label: changed.length ? 'Revised ' + changed.join(', ') : 'Test settings',
    before: `${oldBudgetLabel} · ${oldGoal} ${METRICS[previous.target.metric].unit} · ${oldWeeks}w`,
    after: `${nextBudgetLabel} · ${next.value} ${METRICS[next.metric].unit} · ${next.weeks}w`,
  }
}

type FuturesProps = {
  onThread: (summary: string) => void
  solutionKey?: Solution
  /** The saved planning entry is still being applied, so a solution change is not a user action. */
  restoring?: boolean
  originSignal?: Signal | null
  originProblem?: string
  signals?: Signal[]
  onSolution?: (key: Solution) => void
  overview: Overview
  departments: Department[]
  active: boolean
  context?: Context
  chatResultId?: string | null
  originQuestion?: string
  onReturn: () => void
  onSignals?: () => void
  onEvidence: (ids: string[]) => void
  onDraft: (result: Simulation, plan: PlanResult) => void
  onDiscuss: (result: Simulation) => void
  onBusyChange: (busy: boolean) => void
}

export function Futures({ onThread, solutionKey, restoring, originSignal, originProblem, signals = [], onSolution, overview, departments, active, context, chatResultId, originQuestion, onReturn, onSignals, onEvidence, onDraft, onDiscuss, onBusyChange }: FuturesProps) {
  const scope = context?.scope ?? overview.scope
  const version = overview.dataset.version
  const contextKey = JSON.stringify([context ?? null, scope, version])
  const [savedPlan] = useState(() => readSavedPlan(version))
  const [form, setForm] = useState<Inputs>(() => savedPlan
    ? { ...inputsFrom(context, overview.dataset.seed), ...savedPlan.form }
    : inputsFrom(context, overview.dataset.seed))
  const [result, setResult] = useState<Simulation | null>(null)
  const [resultKey, setResultKey] = useState<string | null>(null)
  const [job, setJob] = useState<Job | null>(null)
  const [pendingMode, setPendingMode] = useState<RunMode | null>(null)
  const busy = pendingMode !== null
  const [cancelPending, setCancelPending] = useState(false)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [reviewView, setReviewView] = useState<'brief' | 'crash'>('brief')
  const [playback, setPlayback] = useState<string | null>(null)
  const [challengeOpen, setChallengeOpen] = useState(false)
  const [challenge, setChallenge] = useState<ChallengeRun | null>(null)
  const [compareAll, setCompareAll] = useState(() => savedPlan ? savedPlan.mode === 'compare' : !solutionKey)
  const [prior, setPrior] = useState<Simulation | null>(null)
  const [trail, setTrail] = useState<TrailItem[]>([])
  const [earlier, setEarlier] = useState<TrailItem | null>(null)
  const [staff, setStaff] = useState(() => savedPlan?.staff ?? '4')
  const [ready, setReady] = useState(false)
  const [cataloguePlans, setCataloguePlans] = useState<Plan[]>([])
  const scopeNames = (ids: string[]) => ids.map((id) => departments.find((department) => department.id === id)?.name ?? id).join(', ')
  const info = solutionKey ? solution(solutionKey) : null
  const mode: 'solution' | 'compare' = info && !compareAll ? 'solution' : 'compare'
  const focus = mode === 'solution' && solutionKey ? focusFor(solutionKey, Number(staff)) : undefined
  const selectedPlan = solutionKey ? planFor(solutionKey, Number(staff), cataloguePlans) : undefined
  useEffect(() => {
    if (mode !== 'solution') return
    const weeks = Number(form.weeks)
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) { setCataloguePlans([]); return }
    let live = true
    api<Plan[]>('/simulations/catalogue?weeks=' + weeks).then((plans) => { if (live) setCataloguePlans(plans) })
      .catch(() => { if (live) setCataloguePlans([]) })
    return () => { live = false }
  }, [mode, form.weeks])
  const previousContext = useRef(contextKey)
  const pendingRestore = useRef<string | null>(savedPlan?.context ?? null)
  const submission = useRef<Submission | null>(null)
  const initiatedJob = useRef<string | null>(null)
  const appliedChat = useRef<string | null>(null)
  const runRevision = useRef(0)
  const reportRef = useRef<HTMLDivElement>(null)
  const challengeRef = useRef<HTMLDivElement>(null)
  const earlierRef = useRef<HTMLDivElement>(null)
  const labRef = useRef<HTMLDivElement>(null)
  const launchMark = useRef<HTMLSpanElement>(null)
  const goalField = useRef<HTMLLabelElement>(null)
  const submitting = useRef(false)
  const running = !!job && ACTIVE.includes(job.status)
  const presenting = pendingMode === 'parallel' || running || !!job?.result_id || result?.run_meta.mode === 'parallel'
  const activeId = job?.id
  const jobStatus = job?.status
  const resultId = job?.result_id
  const awaitingResult = !!resultId && resultId !== result?.id && !error
  const disabled = busy || running || awaitingResult
  const stale = result && resultKey !== JSON.stringify(payloadFor(form, scope, version, result.run_meta.mode, focus))

  const activeProblem = originProblem ?? originSignal?.title ?? originQuestion

  /** Every finished test keeps its own settings and result for later reading. Anonymous runs are ignored. */
  const remember = useCallback((done: Simulation, key: string | null, activeSolution?: Solution, problemLabel?: string) => {
    const item = trailItemFor(done, key, activeSolution, problemLabel ?? activeProblem)
    if (!item) return
    setTrail((old) => {
      const existing = old.find((entry) => entry.result.id === item.result.id)
      if (existing) {
        return old.map((entry) => entry.result.id === item.result.id
          ? { ...item, solution: item.solution ?? entry.solution, problem: item.problem ?? entry.problem }
          : entry)
      }
      return [...old, item].slice(-12)
    })
  }, [activeProblem])

  useEffect(() => { onBusyChange(disabled) }, [disabled, onBusyChange])

  // Bring back the earlier tests and the last result from this browser tab. A result is trusted only
  // when its own run used the dataset now loaded, so old data never looks current.
  useEffect(() => {
    let live = true
    async function restore() {
      if (savedPlan) {
        const restored = (await Promise.all(savedPlan.trail.slice(-12).map(async (ref) => {
          try {
            const item = await api<Simulation>('/simulations/results/' + ref.id)
            if (!live || item.run_meta.dataset_version !== version) return null
            return trailItemFor(item, ref.key, ref.solution, ref.problem)
          } catch {
            return null
          }
        }))).filter((item): item is TrailItem => item !== null)
        if (live) {
          setTrail((current) => {
            const merged = [...restored]
            for (const entry of current) {
              if (!merged.some((existing) => existing.result.id === entry.result.id)) merged.push(entry)
            }
            return merged.slice(-12)
          })
        }
        if (live && savedPlan.result && !sessionStorage.getItem(SAVED_JOB)) {
          try {
            const item = await api<Simulation>('/simulations/results/' + savedPlan.result.id)
            if (live && item.run_meta.dataset_version === version) {
              setResult(item)
              setResultKey(savedPlan.result.key)
              setSelected(item.focus_plan_id ?? preferredPlan(item)?.plan.id ?? null)
            }
          } catch { /* The stored result is gone, so the screen starts clean. */ }
        }
      }
      if (live) setReady(true)
    }
    void restore()
    return () => { live = false }
  }, [])

  useEffect(() => {
    if (!ready) return
    const snapshot: SavedPlan = {
      version, context: contextKey, mode: compareAll ? 'compare' : 'solution', staff, form,
      trail: trail.map((item) => ({ id: item.result.id, key: item.key, label: item.label, verdict: item.verdict,
        planId: item.planId, solution: item.solution, problem: item.problem, setup: item.setup })),
      ...(result ? { result: { id: result.id, key: resultKey } } : {}),
    }
    try {
      sessionStorage.setItem(SAVED_PLAN, JSON.stringify(snapshot))
    } catch { /* The screen keeps working without saved state. */ }
  }, [ready, version, contextKey, compareAll, staff, form, trail, result, resultKey])

  useEffect(() => {
    const previous = sessionStorage.getItem(SAVED_JOB)
    if (previous) {
      try {
        const stored = JSON.parse(sessionStorage.getItem(SAVED_SUBMISSION) ?? 'null') as Submission | null
        if (stored?.id === previous) {
          submission.current = stored
          if (!savedPlan && stored.context === previousContext.current) setForm(stored.form)
          if (stored.challenge) setChallenge({ source: stored.challenge, key: stored.key })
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

  const lastSolution = useRef<Solution | undefined>(solutionKey)
  useEffect(() => {
    if (lastSolution.current === solutionKey) return
    const first = lastSolution.current === undefined
    lastSolution.current = solutionKey
    if (restoring) return
    if (first && savedPlan) {
      setCompareAll(savedPlan.mode === 'compare')
      return
    }
    setCompareAll(!solutionKey)
    setResult(null)
    setResultKey(null)
    setJob(null)
    setSelected(null)
    setPrior(null)
    setChallenge(null)
    setEarlier(null)
    setError('')
    setReviewView('brief')
    sessionStorage.removeItem(SAVED_JOB)
    sessionStorage.removeItem(SAVED_SUBMISSION)
  }, [restoring, savedPlan, solutionKey])

  const missingReference = challenge && !challenge.previous ? challenge.source.resultId : null
  useEffect(() => {
    if (!missingReference) return
    const controller = new AbortController()
    api<Simulation>('/simulations/results/' + missingReference, { signal: controller.signal }).then((previous) => {
      if (controller.signal.aborted) return
      setChallenge((current) => current?.source.resultId === missingReference ? { ...current, previous } : current)
    }).catch(() => {
      if (controller.signal.aborted) return
      setChallenge((current) => current?.source.resultId === missingReference ? { ...current, referenceError: true } : current)
    })
    return () => controller.abort()
  }, [missingReference])

  useEffect(() => {
    if (previousContext.current === contextKey) return
    previousContext.current = contextKey
    // The saved goal and budget belong to this context, so a late-loading scope must not reset them.
    if (pendingRestore.current === contextKey) {
      pendingRestore.current = null
      return
    }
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
    if (chatResultId === result?.id || (submission.current?.context === contextKey &&
      (result?.run_meta.mode === 'parallel' || submission.current.challenge))) {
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
      setChallenge(null)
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

  useEffect(() => {
    if (!resultId) return
    let active = true
    const revision = runRevision.current
    api<Simulation>('/simulations/results/' + resultId).then((saved) => {
      if (saved.run_meta.dataset_version !== version) {
        setJob(null)
        return
      }
      const matching = submission.current?.id === activeId ? submission.current : null
      if (!active || revision !== runRevision.current || (appliedChat.current != null && initiatedJob.current !== activeId && !matching?.challenge)) return
      const applyResult = () => {
        setResult(saved)
        if (matching || initiatedJob.current === activeId) {
          remember(saved, matching?.key ?? null, matching?.solution ?? (saved.focus_plan_id ? solutionKey : undefined),
            matching?.problem ?? activeProblem)
        }
        // Only a focused run may select a plan by solution identity. A broad search presents its own
        // ranking, so an earlier solution match can never displace the best qualifying plan.
        const suggested = saved.focus_plan_id
          ? saved.candidates.filter((row) => row.plan.id === saved.focus_plan_id)
          : matching?.focus && solutionKey && !matching.challenge
            ? saved.candidates.filter((row) => matches(row.plan, solutionKey)) : []
        const initial = suggested.find(row => row.eligible) ?? suggested[0] ?? preferredPlan(saved)
        setSelected(initial?.plan.id ?? null)
        setResultKey(matching?.key ?? null)
        setPlayback(initiatedJob.current === activeId && !matching?.challenge ? saved.id : null)
      }
      if (matching?.challenge?.frontier) {
        flushSync(applyResult)
        const frontier = reportRef.current?.querySelector<HTMLElement>('#decision-frontier')
        if (initiatedJob.current === activeId && frontier?.getClientRects().length) focusSection(frontier)
        return
      }
      if (matching?.challenge) {
        const surface = () => (reportRef.current ?? challengeRef.current)?.querySelector<HTMLElement>('[data-challenge-update]') ?? null
        return shareLayout('challenge-update', surface(), () => {
          if (active && revision === runRevision.current) flushSync(applyResult)
          return surface()
        })
      }
      if (initiatedJob.current === activeId && (saved.focus_plan_id || matching?.focus)) {
        flushSync(applyResult)
        focusSection(outcomeAnchor.current ?? excludedRef.current)
        return
      }
      applyResult()
    }).catch((failure: unknown) => { if (active) setError(displayError(failure)) })
    return () => { active = false }
  }, [activeId, remember, resultId, solutionKey, version])

  function update<K extends keyof Inputs>(key: K, value: Inputs[K]) {
    setForm((old) => ({ ...old, [key]: value }))
  }

  async function run(runMode: RunMode, values = form, amendment?: Omit<ChallengeRun, 'key'>,
    focusPlan: PlanFocus | undefined = focus) {
    if (disabled || submitting.current) return
    setError('')
    const goalValue = Number(values.value)
    const horizon = Number(values.weeks)
    const budget = values.budget.trim() === '' ? null : Number(values.budget)
    const seed = Number(values.seed)
    const samples = Number(values.samples)
    if (values.value.trim() === '' || !Number.isFinite(goalValue) || goalValue < 0 || goalValue > 50000) {
      setError('Enter a goal value between 0 and 50,000.')
      return
    }
    if (values.weeks.trim() === '' || !Number.isInteger(horizon) || horizon < 1 || horizon > 12) {
      setError('Choose a whole planning horizon between 1 and 12 weeks.')
      return
    }
    if (budget !== null && (!Number.isFinite(budget) || !Number.isInteger(budget) || budget < 0 || budget > MAX_BUDGET_INR)) {
      setError('Enter a whole budget between ₹0 and ' + rupees.format(MAX_BUDGET_INR) + ', or leave it empty for no cap.')
      return
    }
    if (values.seed.trim() === '' || !Number.isInteger(seed) || seed < 0 || seed > 2147483647) {
      setError('Enter a whole number seed between 0 and 2,147,483,647.')
      return
    }
    if (runMode === 'parallel') {
      if (values.deepScenarios.length < 1) {
        setError('Choose at least one tested condition in advanced settings.')
        return
      }
      const most = values.searchDepth === 'deep' ? 16 : 12
      if (values.samples.trim() === '' || !Number.isInteger(samples) || samples < 2 || samples > most) {
        setError('Choose between 2 and ' + most + ' samples for a ' + values.searchDepth + ' search.')
        return
      }
    }
    submitting.current = true
    setCancelPending(false)
    setReviewView('brief')
    appliedChat.current = chatResultId ?? null
    runRevision.current += 1
    const payload = payloadFor(values, scope, version, runMode, focusPlan)
    const key = JSON.stringify(payload)
    const linked = runMode === 'parallel' ? amendment ? { ...amendment, key } : challenge?.key === key ? challenge : null : null
    try {
      if (runMode === 'preview') {
        setPendingMode(runMode)
        const data = await api<Simulation>('/simulations/preview', { method: 'POST', body: key })
        setChallenge(null)
        setResult(data)
        setSelected(preferredPlan(data)?.plan.id ?? null)
        setResultKey(key)
        setPlayback(null)
        setJob(null)
        sessionStorage.removeItem(SAVED_JOB)
        sessionStorage.removeItem(SAVED_SUBMISSION)
        requestAnimationFrame(() => focusSection(reportRef.current))
      } else {
        if (linked) {
          flushSync(() => { setPendingMode(runMode); setChallenge(linked) })
          focusSection(focusPlan ? challengeRef.current : reportRef.current)
        } else {
          const plate = () => labRef.current?.querySelector<HTMLElement>('[data-model-plate]') ?? null
          await shareLayout('model-plate', plate(), () => {
            flushSync(() => setPendingMode(runMode))
            labRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' })
            labRef.current?.querySelector<HTMLElement>('[data-model-focus]')?.focus({ preventScroll: true })
            return plate()
          }, [
            { name: 'model-surface', source: labRef.current?.querySelector<HTMLElement>('[data-model-focus]') ?? null,
              target: () => labRef.current?.querySelector<HTMLElement>('[data-model-focus]') ?? null },
            { name: 'model-branch', source: launchMark.current, target: () => labRef.current?.querySelector<HTMLElement>('[data-model-mark]') ?? null },
            { name: 'model-goal', source: goalField.current, target: () => labRef.current?.querySelector<HTMLElement>('.lab-goal') ?? null },
          ])
        }
        const queued = await api<Job>('/simulations/jobs', { method: 'POST', body: key })
        const submitted: Submission = {
          id: queued.id, context: contextKey, form: values, key, challenge: linked?.source, focus: focusPlan,
          solution: focusPlan ? solutionKey : undefined, problem: activeProblem,
        }
        submission.current = submitted
        initiatedJob.current = queued.id
        if (!linked) setChallenge(null)
        if (focusPlan && result && !linked) setPrior(result)
        setEarlier(null)
        // A challenge keeps the decision it questions on screen until the revised result arrives.
        if (!linked) setResult(null)
        setJob(queued)
        sessionStorage.setItem(SAVED_JOB, queued.id)
        sessionStorage.setItem(SAVED_SUBMISSION, JSON.stringify(submitted))
      }
    } catch (failure) {
      setError(displayError(failure))
      if (runMode === 'parallel' && !linked) requestAnimationFrame(() => launchMark.current?.closest('button')?.focus())
    } finally {
      setPendingMode(null)
      submitting.current = false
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
    const panel = (kind: ReviewView) => reportRef.current?.querySelector(`[data-review-view="${kind}"]`)
    const title = (kind: ReviewView) => panel(kind)?.querySelector<HTMLElement>(
      kind === 'crash' ? '[data-crash-title]' : '[data-brief-title]') ?? null
    const source = transfer?.sourceTitle ?? (reviewView !== view ? title(reviewView) : null)
    const specimen = (kind: ReviewView) => panel(kind)?.querySelector<HTMLElement>('[data-review-model]') ?? null
    shareLayout('selected-plan', source, () => {
      flushSync(() => {
        transfer?.closeLab()
        if (transfer) setSelected(transfer.planId)
        setReviewView(view)
      })
      focusSection(reportRef.current)
      return title(view)
    }, [{ name: 'selected-model', source: transfer ? transfer.sourceModel : specimen(reviewView), target: () => specimen(view) }])
  }

  function editGoal() {
    const field = goalField.current?.querySelector('input')
    field?.scrollIntoView({ block: 'center', behavior: 'instant' })
    field?.focus({ preventScroll: true })
  }

  const choice = result?.candidates.find((option) => option.plan.id === selected)
  useEffect(() => {
    let status = 'Goal setup'
    if (busy || running) status = 'Testing plans'
    else if (stale) status = 'Changes need testing'
    else if (result?.run_meta.mode === 'preview') status = 'Preview only'
    else if (result) status = choice?.eligible ? 'Ready for decision review' : 'Review the tested plan'
    onThread([METRICS[form.metric].label + ' ≤ ' + form.value + ' ' + METRICS[form.metric].unit, form.weeks + ' weeks',
      form.budget.trim() !== '' ? rupees.format(Number(form.budget)) + ' budget' : 'No budget cap', status].join(' · '))
  }, [onThread, form.metric, form.value, form.weeks, form.budget, busy, running, stale, result, choice])
  const mayChallenge = !stale && !disabled && !!choice?.eligible && result?.run_meta.mode === 'parallel' && result.run_meta.status === 'complete'
  const activeBroadChallenge = challenge && !challenge.source.focused ? challenge : null
  const broadUpdated = activeBroadChallenge && !busy && result && resultKey === activeBroadChallenge.key ? result : null
  const broadShowResults = !!result && (!activeBroadChallenge || !!broadUpdated) && !result.focus_plan_id
  const broadChallengeJob = job && activeBroadChallenge?.key === submission.current?.key && job.id === submission.current?.id ? job : null
  const broadCompletedParallel = broadShowResults && result?.run_meta.mode === 'parallel' && result.run_meta.status === 'complete'
  const broadCanTestBudget = !!(broadCompletedParallel && !stale && !disabled && result?.planning_context)
  const broadCanRescue = broadCanTestBudget && !result?.candidates.some(({ eligible }) => eligible)

  function testChallenge(id: Assumption, value: string, change: AssumptionChange) {
    if (!mayChallenge || !result || !choice) return
    const next = changeAssumption(form, id, value)
    const source = { resultId: result.id, planId: choice.plan.id, planLabel: choice.plan.label, change }
    setChallengeOpen(false)
    setForm(next)
    void run('parallel', next, { source, previous: result })
  }

  function authorizeRescue(option: RescueOption, change: AssumptionChange) {
    if (!result || !broadCanRescue || (option.kind !== 'staffing' && option.value === null)) return
    const next = { ...form }
    if (option.kind === 'staffing') next.searchDepth = 'deep'
    if (option.kind === 'budget') next.budget = String(option.value)
    if (option.kind === 'goal') next.value = String(option.value)
    if (option.kind === 'timeline') next.weeks = String(option.value)
    const prior = preferredPlan(result) ?? result.baseline
    const source: ChallengeSource = {
      resultId: activeBroadChallenge?.source.resultId ?? result.id,
      planId: activeBroadChallenge?.source.planId ?? prior.plan.id,
      planLabel: activeBroadChallenge?.source.planLabel ?? prior.plan.label,
      wasQualified: activeBroadChallenge ? activeBroadChallenge.source.wasQualified : prior.eligible,
      change,
      rescue: { planId: option.plan_id, wasExcluded: result.rejected.some(({ plan }) => plan.id === option.plan_id) },
    }
    setForm(next)
    void run('parallel', next, { source, previous: activeBroadChallenge ? activeBroadChallenge.previous : result })
  }

  function testFrontierBudget(budget: number, planId: string, condition?: ScenarioName) {
    if (!result || !broadCanTestBudget || submitting.current || !result.planning_context || !Number.isInteger(budget) || budget < 0 || budget > MAX_BUDGET_INR) return
    const before = effectiveBudget(result)
    if (before === budget) return
    const next = changeAssumption(form, 'budget', String(budget))
    const previous = choice?.eligible ? choice : preferredPlan(result) ?? result.baseline
    const source: ChallengeSource = {
      resultId: result.id, planId: previous.plan.id, planLabel: previous.plan.label, wasQualified: previous.eligible,
      change: { label: 'Budget', before: before === null ? 'No cap' : rupees.format(before), after: rupees.format(budget) },
      frontier: { planId, condition, wasExcluded: result.rejected.some(({ plan }) => plan.id === planId) },
    }
    setForm(next)
    void run('parallel', next, { source, previous: result })
  }

  const setup: SolutionSetup = { metric: form.metric, value: form.value, weeks: form.weeks, budget: form.budget, hiring: form.hiring, staff }
  const focusedPlan = result?.focus_plan_id ? result.candidates.find((row) => row.plan.id === result.focus_plan_id) : undefined
  const focusRejected = result?.focus_plan_id && !focusedPlan
    ? result.rejected.find((row) => row.plan.id === result.focus_plan_id) : undefined
  const outcomeAnchor = useRef<HTMLDivElement>(null)
  const excludedRef = useRef<HTMLElement>(null)
  const revealOutcome = () => {
    const panel = outcomeAnchor.current
    if (!panel) return
    panel.scrollIntoView({ block: 'start', behavior: 'instant' })
    panel.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  }
  const broadTools = broadCompletedParallel && result ? <DecisionTools key={result.id} result={result} reference={activeBroadChallenge?.previous}
    canRescue={broadCanRescue} resume={activeBroadChallenge?.source.frontier} rescue={activeBroadChallenge?.source.rescue}
    onAuthorize={authorizeRescue} onTestBudget={broadCanTestBudget ? testFrontierBudget : undefined} onEdit={editGoal} onEvidence={onEvidence} /> : null

  const trailPanel = trail.length > 0 ? <section className="solution-trail" aria-label="Decision trail">
    <h2>Earlier tests</h2>
    <ol>{trail.map((item) => {
      const shown = item.result.candidates.find((row) => row.plan.id === item.planId)
      const measured = shown?.outcome[TARGET_OUTCOME[item.setup.metric]] ?? null
      const differences = trailDifferences(item, result)
      const activeItem = item.result.id === result?.id
      const title = item.solution ? solution(item.solution)?.action : 'Comparison'
      const summaryLine = item.verdict === 'not_tested'
        ? VERDICT_LABEL[item.verdict] +
          (item.modeledCostInr != null ? ' · ' + rupees.format(item.modeledCostInr) + ' modeled' : '') +
          (item.exclusionReasons[0] ? ' · ' + item.exclusionReasons[0] : '')
        : VERDICT_LABEL[item.verdict] +
          ' · ' + (measured === null ? 'No measured goal' : number.format(Math.round(measured * 10) / 10) + ' ' + GOAL_PLAIN[item.setup.metric].unit) +
          ' · ' + (shown ? rupees.format(shown.plan.modeled_cost_inr) : '—') + ' modeled'
      return <li key={item.result.id} data-verdict={item.verdict} data-active={activeItem || undefined}>
        <span><b>{title && title !== item.label ? title + ' · ' : ''}{item.label}</b>
          <small>{summaryLine} · {printDate(item.result.projected_start)}–{printDate(item.result.projected_end, true)}</small>
          {activeItem ? <small className="trail-tag">Current test</small> : differences.length > 0 &&
            <small className="trail-tag">Not directly comparable · different {differences.join(', ')}</small>}</span>
        <button type="button" className="text-button" onClick={() => {
          setEarlier(item)
          requestAnimationFrame(() => earlierRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' }))
        }}>Reopen</button>
      </li>
    })}</ol>
    <p className="subtle">This demo keeps the latest 12 completed tests in this browser tab, each with its own goal, budget and conditions. Reopen one to read its settings and figures.</p>
  </section> : null
  const earlierPanel = earlier
    ? <div ref={earlierRef} tabIndex={-1} className="earlier-anchor"><TrailOutcome item={earlier} onClose={() => setEarlier(null)} onEvidence={onEvidence} /></div> : null
  const saved = submission.current
  const activeForm = pendingMode !== 'parallel' && saved?.id === activeId ? saved?.form ?? form : form
  const labGoal = pendingMode !== 'parallel' && result?.run_meta.mode === 'parallel' ? result.target :
    presenting ? { metric: activeForm.metric, value: Number(activeForm.value), horizon_weeks: Number(activeForm.weeks) } : undefined
  const goalLabel = labGoal ? `${SHORT_LABEL[labGoal.metric]} ≤ ${number.format(labGoal.value)} ${METRICS[labGoal.metric].unit} · ${labGoal.horizon_weeks} weeks` : undefined
  if (mode === 'solution' && info) {
    const solutionGoal = result?.target ?? { metric: form.metric, value: Number(form.value) || 0, horizon_weeks: Number(form.weeks) || 8 }
    const solutionGoalLabel = SHORT_LABEL[solutionGoal.metric] + ' ≤ ' + number.format(solutionGoal.value) + ' ' +
      METRICS[solutionGoal.metric].unit + ' · ' + solutionGoal.horizon_weeks + ' weeks'
    const settings = <fieldset disabled={disabled} className="solution-settings">
      <div className="scenarios" aria-label="Tested conditions">
        {Object.entries(SCENARIOS).filter(([key]) => key !== 'custom').map(([key, label]) => {
          const scenario = key as ScenarioName
          return <label key={key}><input type="checkbox" checked={form.deepScenarios.includes(scenario)} onChange={(event) => {
            update('deepScenarios', event.target.checked ? [...form.deepScenarios, scenario] :
              form.deepScenarios.filter((item) => item !== scenario))
          }} />{label}</label>
        })}
      </div>
      <div className="control-grid settings-grid">
        <label>Samples per condition<input type="number" min="2" max="12" value={form.samples}
          onChange={(event) => update('samples', event.target.value)} /></label>
        <label>Random seed<input type="number" min="0" max="2147483647" value={form.seed}
          onChange={(event) => update('seed', event.target.value)} /></label>
        <label>Search depth<select value={form.searchDepth} onChange={(event) => {
          update('searchDepth', event.target.value as Inputs['searchDepth'])
        }}><option value="standard">Standard</option><option value="deep">Deep</option></select></label>
        <label>Temporary staffing cap<input type="number" min="0" max="20" placeholder="Optional" value={form.maxStaff}
          onChange={(event) => update('maxStaff', event.target.value)} /></label>
        <label>Maximum lead (weeks)<input type="number" min="0" max="12" placeholder="Optional" value={form.lead}
          onChange={(event) => update('lead', event.target.value)} /></label>
        <label>Maximum overtime hours<input type="number" min="0" max="500" step="any" placeholder="Optional"
          value={form.overtime} onChange={(event) => update('overtime', event.target.value)} /></label>
      </div>
      {form.deepScenarios.includes('custom') && <div className="control-grid custom-fields">
        <label>Custom demand increase (%)<input type="number" min="0" max="100" step="any" value={form.shockDemand}
          onChange={(event) => update('shockDemand', event.target.value)} /></label>
        <label>Custom staff unavailable<input type="number" min="0" max="5" value={form.shockStaff}
          onChange={(event) => update('shockStaff', event.target.value)} /></label>
      </div>}
    </fieldset>
    const challengeRun = (change: AssumptionChange): Omit<ChallengeRun, 'key'> | undefined => {
      const previousResult = result?.focus_plan_id && focusedPlan
        ? result
        : challenge?.source.focused && challenge.previous
          ? challenge.previous
          : null
      const previousPlan = previousResult?.focus_plan_id
        ? previousResult.candidates.find((row) => row.plan.id === previousResult.focus_plan_id)
        : undefined
      if (!previousResult || !previousPlan) return undefined
      return {
        previous: previousResult,
        source: {
          resultId: previousResult.id,
          planId: previousPlan.plan.id,
          planLabel: previousPlan.plan.label,
          wasQualified: previousPlan.eligible,
          focused: true,
          change,
        },
      }
    }
    const quick = (patch: Partial<Inputs>, change: AssumptionChange) => {
      const next = { ...form, ...patch }
      setForm(next)
      void run('parallel', next, challengeRun(change))
    }
    const withCustom = (demand: string, staffUnavailable: string): Partial<Inputs> => ({
      deepScenarios: Array.from(new Set([...form.deepScenarios, 'custom'])) as ScenarioName[],
      shockDemand: demand, shockStaff: staffUnavailable,
    })
    const customBefore = () => {
      if (!form.deepScenarios.includes('custom')) return 'No custom case'
      const parts = []
      if (Number(form.shockDemand) > 0) parts.push('+' + assumptionNumber.format(Number(form.shockDemand)) + '% demand')
      if (Number(form.shockStaff) > 0) parts.push(form.shockStaff + ' staff unavailable')
      return parts.join(', ') || 'No custom stress'
    }
    const activeFocusedChallenge = challenge?.source.focused ? challenge : null
    const focusedUpdated = activeFocusedChallenge && !busy && result && resultKey === activeFocusedChallenge.key ? result : null
    const focusedChallengeJob = job && activeFocusedChallenge?.key === submission.current?.key && job.id === submission.current?.id ? job : null
    const testingFocusedChallenge = Boolean(activeFocusedChallenge && !focusedUpdated && result && focusedPlan && (busy || running || awaitingResult))
    const historicalResult = activeFocusedChallenge && focusRejected ? activeFocusedChallenge.previous ?? null : null
    const historicalPlan = historicalResult?.focus_plan_id
      ? historicalResult.candidates.find((row) => row.plan.id === historicalResult.focus_plan_id)
      : undefined
    return <div className="futures solution-mode">
      <div className="solution-topbar">
        {onSignals && <button type="button" className="text-button" onClick={onSignals}><ArrowLeft size={15} /> Back to Signals</button>}
        <span className="subtle">{info.investigation ? 'Operational investigation' : 'Testable in the model'} ·
          {' '}{printDate(scope.period.start)}–{printDate(scope.period.end, true)}</span>
      </div>
      <SolutionJourney info={info} planKey={solutionKey ?? 'reuse'} signal={originSignal ?? null} pool={signals}
        setup={setup} plan={selectedPlan ?? null} onSetup={(patch) => {
          if (patch.staff !== undefined) setStaff(patch.staff)
          const rest = { ...patch }
          delete rest.staff
          setForm((old) => ({ ...old, ...rest }))
        }} disabled={disabled}
        onTest={() => {
          const sameStaff = !info.staff || Number(staff) === focusedPlan?.plan.temporary_staff
          if (result?.focus_plan_id && focusedPlan && stale && sameStaff) {
            void run('parallel', form, challengeRun(settingsChange(result, form)))
          } else {
            void run('parallel')
          }
        }} onCompareAll={() => setCompareAll(true)}
        onSwitch={(key) => onSolution?.(key)} onEvidence={onEvidence} running={running || pendingMode === 'parallel'}
        job={job} scenarios={form.deepScenarios} advanced={settings}
        notice={result && !result.focus_plan_id ? 'These results compare every solution. Test this solution to see its own result.' : undefined} />
      {error && (!activeFocusedChallenge || focusedUpdated) && <p className="inline-error plan-notice" role="alert">{error}</p>}
      {activeFocusedChallenge && <div ref={challengeRef} tabIndex={-1} className="focused-challenge">
        <ChallengeComparison source={activeFocusedChallenge.source} previous={activeFocusedChallenge.previous}
          referenceError={activeFocusedChallenge.referenceError} updated={focusedUpdated} working={!focusedUpdated && disabled}
          job={focusedChallengeJob} error={error}
          canRetry={activeFocusedChallenge.key === JSON.stringify(payloadFor(form, scope, version, 'parallel', focus))}
          onRetry={() => void run('parallel', form, activeFocusedChallenge.previous ? { source: activeFocusedChallenge.source, previous: activeFocusedChallenge.previous } : undefined)}
          onEdit={editGoal} onCancel={focusedChallengeJob && running ? cancel : undefined}
          cancelling={cancelPending} onEvidence={onEvidence} />
      </div>}
      {focusRejected && <section ref={excludedRef} tabIndex={-1} className="solution-excluded" aria-label="Solution not tested">
        <span className="brief-state hold"><CircleMinus size={16} /> {VERDICT_LABEL.not_tested}</span>
        <h2>This solution was not tested</h2>
        <p>AFTERIF checks cost, staffing and lead time before it runs a plan. {info.action} did not pass that check
          with the current settings. The modeled cost is {rupees.format(focusRejected.plan.modeled_cost_inr)}.</p>
        <ul>{focusRejected.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
        <div className="solution-actions">
          {focusRejected.reasons.some((reason) => reason.toLowerCase().includes('hiring')) &&
            <button type="button" className="button secondary" disabled={disabled}
              onClick={() => quick({ hiring: 'any' }, {
                label: 'Staffing rule',
                before: form.hiring === 'none' ? 'No additional staffing' : form.hiring === 'no_permanent' ? 'No permanent hiring' : 'Staffing changes allowed',
                after: 'Staffing changes allowed',
              })}>Allow additional staffing and test again</button>}
          {focusRejected.reasons.some((reason) => reason.toLowerCase().includes('budget')) &&
            <button type="button" className="button secondary" disabled={disabled}
              onClick={() => quick({ budget: String(focusRejected.plan.modeled_cost_inr) }, {
                label: 'Budget',
                before: form.budget.trim() === '' ? 'No cap' : rupees.format(Number(form.budget)),
                after: rupees.format(focusRejected.plan.modeled_cost_inr),
              })}>
              Raise the budget to {rupees.format(focusRejected.plan.modeled_cost_inr)} and test again</button>}
          <button type="button" className="button ghost" disabled={disabled} onClick={editGoal}>Change the goal or limit</button>
          <button type="button" className="button ghost" onClick={() => setCompareAll(true)}>Compare all solutions <ArrowRight size={16} /></button>
        </div>
      </section>}
      {result && focusedPlan && <>
        <div ref={outcomeAnchor} tabIndex={-1} className="outcome-anchor">
          <SolutionOutcome result={result} plan={focusedPlan} info={info} planKey={solutionKey ?? 'reuse'}
            previous={activeFocusedChallenge?.previous ?? prior} disabled={disabled} stale={!!stale}
            historical={testingFocusedChallenge ? {
              badge: 'Historical result',
              note: `Testing revised conditions (${activeFocusedChallenge!.source.change.label}: ${activeFocusedChallenge!.source.change.before} → ${activeFocusedChallenge!.source.change.after}). Drafting is paused until the new test finishes.`,
            } : undefined}
            onEvidence={onEvidence} onDraft={(plan) => { if (!stale && !testingFocusedChallenge) onDraft(result, plan) }}
            onCompareAll={() => setCompareAll(true)} onSwitch={(key) => onSolution?.(key)} onEdit={editGoal}
            onRemoved={() => {
              setResult(null); setResultKey(null); setPrior(null); setSelected(null); setChallenge(null)
              sessionStorage.removeItem(SAVED_JOB); sessionStorage.removeItem(SAVED_SUBMISSION)
            }} />
        </div>
        {result.run_meta.mode === 'parallel' && <section className="solution-timing">
          <InterventionWindow key={result.id + focusedPlan.plan.id} result={result} choice={focusedPlan}
            autoCompare onEvidence={onEvidence} />
        </section>}
        <section className="solution-campus" aria-labelledby="solution-campus-title">
          <h2 id="solution-campus-title">Without this solution vs with this solution</h2>
          <p>Both campuses start from the same waiting list under the same conditions. The model changes only what this solution changes.</p>
          <div className="lab-anchor" ref={labRef}>
            <LabPlayback initialPlan={focusedPlan.plan.id} guided departments={departments} result={result} job={null}
              busy={false} goalLabel={solutionGoalLabel} cancelPending={false} active={active} autoPlay={false}
              onReview={revealOutcome} onFeaturePlan={() => setSelected(focusedPlan.plan.id)} />
          </div>
        </section>
        <section className="solution-shifts" aria-labelledby="solution-shifts-title">
          <h2 id="solution-shifts-title">What if things change?</h2>
          <p>Each option starts a new test with the same solution. The result above stays on this page,
            and the new figures appear only after the model finishes.</p>
          <p className="subtle">{form.deepScenarios.includes('high_demand')
            ? 'Higher demand at +20% is already part of this test.'
            : 'Higher demand is not included in this test yet. Add it in advanced settings.'}</p>
          <div className="solution-actions">
            <button type="button" className="button secondary" disabled={disabled}
              onClick={() => quick(withCustom('40', '0'), { label: 'Custom demand increase', before: customBefore(), after: '+40%' })}>
              More students need support (+40%)</button>
            <button type="button" className="button secondary" disabled={disabled}
              onClick={() => quick(withCustom('0', '2'), { label: 'Custom staff shortage', before: customBefore(), after: '2 staff unavailable' })}>
              Two counsellors become unavailable</button>
            {form.budget.trim() !== '' && Number(form.budget) > 0 && <button type="button" className="button secondary" disabled={disabled}
              onClick={() => {
                const reduced = Math.floor(Number(form.budget) * .75)
                quick({ budget: String(reduced) }, { label: 'Budget', before: rupees.format(Number(form.budget)), after: rupees.format(reduced) })
              }}>
              Management cuts the budget by a quarter</button>}
            <button type="button" className="button ghost" disabled={disabled} onClick={editGoal}>Change the goal or limit</button>
          </div>
        </section>
      </>}
      {!focusedPlan && focusRejected && historicalResult && historicalPlan && <div className="retained-historical">
        <SolutionOutcome result={historicalResult} plan={historicalPlan} info={info} planKey={solutionKey ?? 'reuse'}
          disabled={disabled} stale={true}
          historical={{
            badge: 'Historical result',
            note: 'Retained from the earlier run because the revised settings excluded this solution. Drafting is disabled under the current limits.',
          }}
          archived
          onEvidence={onEvidence} onDraft={() => {}}
          onCompareAll={() => setCompareAll(true)} onSwitch={(key) => onSolution?.(key)} onEdit={editGoal}
          onRemoved={() => {
            setResult(null); setResultKey(null); setPrior(null); setSelected(null); setChallenge(null)
            sessionStorage.removeItem(SAVED_JOB); sessionStorage.removeItem(SAVED_SUBMISSION)
          }} />
      </div>}
      {job && (job.error || job.status === 'cancelled' || job.status === 'failed') && <div className="job" aria-live="polite">
        <p>{job.status === 'cancelled' ? 'Run cancelled' : job.error ?? 'The run did not finish.'}</p>
        <button type="button" className="text-button" onClick={() => void run('parallel')}>Try again</button>
      </div>}
      {trailPanel}
      {earlierPanel}
    </div>
  }

  return (
    <div className="futures">
      {originQuestion && <div className="planning-origin">
        <button type="button" className="text-button" onClick={onReturn}><ArrowLeft size={16} /> Return to investigation</button>
        <span data-planning-question title={originQuestion}>{originQuestion}</span>
      </div>}
      {info && solutionKey && <div className="sig-origin compare-origin">
        <button type="button" className="text-button" onClick={() => setCompareAll(false)}>
          <ArrowLeft size={15} /> Back to {info.action}</button>
        <div><b>Compare all solutions</b><p>AFTERIF tests every plan that fits the goal, budget and staffing limits,
          then reports the best result and the alternatives it tested.</p></div>
      </div>}
      {!!result?.focus_plan_id && <p className="plan-callout warning" role="status">
        The last test looked at one selected solution, so it is not shown as a full comparison.
        {' '}<button type="button" className="text-button" onClick={() => setCompareAll(false)}>Return to that solution</button>
      </p>}
      <div className="lab-layout" data-preflight={!presenting || undefined}>
      <section className="card plan-controls" aria-labelledby="decision-setup-title">
        <div className="plan-header"><h1 id="decision-setup-title">{info && solutionKey
          ? 'What would you like AFTERIF to achieve?' : 'What would you like AFTERIF to achieve?'}</h1><p className="subtle">
          Synthetic baseline · {printDate(scope.period.start)}–{printDate(scope.period.end, true)}
          {scope.excluded_department_ids.length ? ' · Excluding ' + scopeNames(scope.excluded_department_ids) : ''}
          {scope.department_ids.length ? ' · ' + scopeNames(scope.department_ids) : ''}
        </p></div>
        <form onSubmit={(event) => { event.preventDefault(); void run('parallel') }}
          onInvalidCapture={(event) => {
            const disclosure = event.target instanceof HTMLElement ? event.target.closest('details') : null
            if (disclosure) disclosure.open = true
          }}>
          <fieldset disabled={disabled} className="control-fieldset">
            <PlanningPanel
              setup={{ metric: form.metric, value: form.value, weeks: form.weeks, budget: form.budget, hiring: form.hiring }}
              onSetup={(patch) => setForm((old) => ({ ...old, ...patch }))}
              disabled={disabled} goalRef={goalField} scenarios={form.deepScenarios}
              basis={<>
                <p id="goal-help">{METRICS[form.metric].help}</p>
                <p className="subtle">The starting goal comes from the agreed wellbeing review policy.
                  The budget is a demonstration planning figure, not a university record.</p>
              </>}
              actions={<button className="button primary explore-button" type="submit">
                <span ref={launchMark}><BrandMark size={20} /></span> Explore possible futures</button>}
              advanced={<>
                <div className="scenarios" aria-label="Tested conditions">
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
                {(form.scenario === 'custom' || form.deepScenarios.includes('custom')) && <div className="control-grid custom-fields">
                  <label>Custom demand increase (%)<input type="number" min="0" max="100" step="any" value={form.shockDemand}
                    onChange={(event) => update('shockDemand', event.target.value)} /></label>
                  <label>Custom staff unavailable<input type="number" min="0" max="5" value={form.shockStaff}
                    onChange={(event) => update('shockStaff', event.target.value)} /></label>
                </div>}
                <div className="plan-actions advanced-previews">
                  <button className="button secondary" type="button" onClick={(event) => {
                    if (event.currentTarget.form?.reportValidity()) void run('preview')
                  }}><Play size={15} /> Preview one test</button>
                  {result && <button className="button secondary break-button" type="button" onClick={breakDecision}>
                    <Shield size={16} /> Preview higher demand and fewer staff
                  </button>}
                </div>
              </>} />
          </fieldset>
        </form>
        {error && (!activeBroadChallenge || broadUpdated) && <p className="inline-error plan-notice" role="alert">{error}</p>}
        {pendingMode === 'preview' && <p className="pending" role="status"><span className="spinner" /> Starting comparison…</p>}
        {job && (job.error || job.status === 'cancelled') && <div className="job" aria-live="polite">
          {job.status === 'cancelled' && <p>Run cancelled</p>}
          {job.error && <p className="inline-error">{job.error}</p>}
        </div>}
      </section>
      <div className="lab-anchor" ref={labRef}>
        <LabPlayback initialPlan={solutionKey && choice?.eligible ? choice.plan.id : undefined} guided={!!solutionKey} departments={departments} result={pendingMode === 'parallel' ? null : result} job={job} busy={busy} goalLabel={goalLabel}
          onCancelRun={running ? cancel : undefined} cancelPending={cancelPending}
          active={active} autoPlay={active && !!result && playback === result.id}
          onReview={showReport} onFeaturePlan={setSelected} />
      </div>
      </div>
      {(broadShowResults || activeBroadChallenge) && <div className="review-workspace" ref={reportRef} tabIndex={-1} aria-label="Review simulation results">
        {broadShowResults && stale && <p className="plan-callout warning" role="status">These results use earlier settings. Explore possible futures again before making a decision.</p>}
        {broadShowResults && result && <>
        <div className="review-switch" role="group" aria-label="Result views">
          {choice && <button type="button" aria-pressed={reviewView === 'crash'} onClick={() => showReport('crash')}><Shield size={16} /> Longer waits</button>}
          <button type="button" aria-pressed={reviewView === 'brief' || !choice} onClick={() => showReport('brief')}><Check size={16} /> Decision brief</button>
          {result.run_meta.mode === 'parallel' && <button type="button" className="back-to-model"
            onClick={() => focusSection(labRef.current?.querySelector<HTMLElement>('[data-model-focus]'))}>
            <ArrowLeft size={16} /> Back to campus
          </button>}
        </div>
        {choice && <div data-review-view="crash" hidden={reviewView !== 'crash'}>
          <CrashTest key={result.id + ':' + choice.plan.id} result={result} option={choice} onEvidence={onEvidence} />
        </div>}
        </>}
        {activeBroadChallenge && <div hidden={!!broadUpdated && reviewView === 'crash' && !!choice}>
          <ChallengeComparison source={activeBroadChallenge.source} previous={activeBroadChallenge.previous} referenceError={activeBroadChallenge.referenceError}
            updated={broadUpdated} working={!broadUpdated && disabled} job={broadChallengeJob} error={error}
            canRetry={activeBroadChallenge.key === JSON.stringify(payloadFor(form, scope, version, 'parallel'))}
            onRetry={() => void run('parallel')} onEdit={editGoal}
            onReview={stale ? undefined : () => focusSection(reportRef.current?.querySelector<HTMLElement>('[data-review-view="brief"]'))}
            onCancel={broadChallengeJob && running ? cancel : undefined}
            cancelling={cancelPending} onEvidence={onEvidence} tools={broadTools} canRescue={broadCanRescue} />
        </div>}
        {broadShowResults && result && <>
        <div data-review-view="brief" tabIndex={-1} hidden={reviewView === 'crash' && !!choice}>
          {broadCanTestBudget && solutionKey && <section className="solution-results"><h2>{solution(solutionKey).action}</h2>
            <p>These tested plans use the suggested approach. Compare their timing or inspect all plans below.</p>
            {result.candidates.some(r => matches(r.plan, solutionKey)) ? result.candidates.filter(r => matches(r.plan, solutionKey)).map(r =>
              <button className="button secondary" key={r.plan.id} aria-pressed={choice?.plan.id === r.plan.id}
                onClick={() => setSelected(r.plan.id)}>{r.plan.label} · {r.eligible ? 'Meets the checks' : 'Did not qualify'}</button>) :
              <p>No matching plan was tested within these limits.</p>}
          </section>}
          {broadCanTestBudget && choice && <InterventionWindow key={result.id + choice.plan.id} result={result}
            choice={choice} autoCompare={!!solutionKey && choice.eligible} onEvidence={onEvidence} />}
          <DecisionBrief key={result.id + ':' + selected} result={result} overview={overview} option={choice} disabled={disabled} stale={!!stale}
            onChallenge={mayChallenge ? () => setChallengeOpen(true) : undefined} tools={!activeBroadChallenge ? broadTools : undefined}
            onEvidence={onEvidence} onDraft={(option) => onDraft(result, option)} onDiscuss={() => onDiscuss(result)} onEdit={editGoal} />
        </div>
        <details className="card technical-results">
          <summary>Technical results</summary>
          <div>
            <FutureTrajectory result={result} selected={choice} onEvidence={onEvidence} />
            <Comparison result={result} choice={choice} onSelect={(id) => { setSelected(id); showReport('crash') }} onEvidence={onEvidence} />
          </div>
        </details>
        </>}
      </div>}
      {trailPanel}
      {earlierPanel}
      {challengeOpen && mayChallenge && choice && <ChallengeEditor plan={choice} options={challengeOptions(form)}
        onClose={() => setChallengeOpen(false)} onTest={testChallenge} />}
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
  const field = frontierMetrics[result.target.metric].key
  const closest = result.candidates.find((item) => item.plan.id === result.closest_plan_id) ??
    result.candidates.reduce<PlanResult | undefined>((best, item) => {
    const value = item.outcome[field]
    if (value === null) return best
    const previous = best?.outcome[field]
    return previous == null || value < previous ? item : best
  }, undefined)
  return <section className="card comparison">
      <div className="card-top">
        <div><h2>Tested plans</h2><p className="subtle">{goalText(result.target)} · {result.target.horizon_weeks} weeks ·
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
  const specimen = campusThumbnail(option.plan)
  const affected = option.cohorts.filter((cohort) => cohort.status === 'fail')
  const missing = option.cohorts.filter((cohort) => cohort.status === 'not_assessed')
  return <section className="card comparison crash" aria-label="Longer-wait checks">
    <header className="crash-masthead">
      <div className="review-identity"><BrandMark size={22} /><h2>Check longer waits</h2></div>
      {specimen && <img className="review-model" data-review-model src={specimen} alt="" width="280" height="168" />}
    </header>
    <TailComparison result={result} option={option} onEvidence={onEvidence} />
    {(affected.length > 0 || missing.length > 0) && <div className="cohort-alerts">
      {affected.length > 0 && <p><b>Access worsened beyond the model limits</b> {affected.map((cohort) => cohort.label).join(', ')}</p>}
      {missing.length > 0 && <p><b>Too few visits to check access</b> {missing.map((cohort) => cohort.label).join(', ')}</p>}
    </div>}
    <details className="comparison-details crash-guardrails"><summary>How this plan handled the checks</summary>
    <div className="rail-grid">{option.guardrails.map((gate) => (
      <article key={gate.name} className={'rail ' + gate.status}>
        <h3>{checkLabel(gate.name)}</h3><TestStatus status={gate.status} />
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
