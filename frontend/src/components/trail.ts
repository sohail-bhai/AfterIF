import { aggregateMeets, verdictFor, type Solution, type Verdict } from './solutions'
import type { GoalMetric, Plan, PlanResult, ScenarioName, Simulation } from '../types'

export type TrailScenario = {
  name: ScenarioName
  demand_increase_pct: number | null
  staff_unavailable: number | null
  samples: number
}

/** The planning settings a completed test used. They travel with the result, never with the current form. */
export type TrailSetup = {
  metric: GoalMetric
  value: string
  weeks: string
  budget: string
  hiring: 'no_permanent' | 'any' | 'none'
  maxStaff: string
  maxLead: string
  maxOvertime: string
  staff: string
  scenarios: ScenarioName[]
  scenarioSpecs: TrailScenario[]
  seed: number
  mode: 'preview' | 'parallel'
  searchDepth: 'quick' | 'standard' | 'deep' | null
  feasibleUntested: number
}

export type TrailItem = {
  result: Simulation
  key: string | null
  label: string
  verdict: Verdict
  planId: string
  solution?: Solution
  problem?: string
  modeledCostInr: number | null
  exclusionReasons: string[]
  setup: TrailSetup
}

/** The plan a result was reported against. A focused run names it; a broad run uses its tested winner. */
export function trailPlan(result: Simulation): PlanResult | undefined {
  const focused = result.focus_plan_id
    ? result.candidates.find((row) => row.plan.id === result.focus_plan_id) : undefined
  return focused ??
    result.candidates.find((row) => row.plan.id === result.qualifying_plan_id) ??
    result.candidates.find((row) => row.eligible) ??
    result.candidates[0]
}

export function trailRejectedPlan(result: Simulation): Plan | undefined {
  if (result.focus_plan_id) {
    return result.rejected.find((row) => row.plan.id === result.focus_plan_id)?.plan ?? result.rejected[0]?.plan
  }
  return result.rejected[0]?.plan
}

function inferSolution(plan: Plan | undefined): Solution | undefined {
  if (!plan) return undefined
  if (plan.temporary_staff > 0 && plan.recover_slots) return 'combined'
  if (plan.temporary_staff > 0) return 'staff'
  if (plan.recover_slots) return 'reuse'
  if (plan.expedite_intake) return 'intake'
  return undefined
}

function scenarioSpecsFor(result: Simulation): TrailScenario[] {
  const source = trailPlan(result)?.scenarios ?? result.baseline.scenarios
  return source.map((row) => ({
    name: row.name,
    demand_increase_pct: row.name === 'custom'
      ? (row.demand_increase_pct ?? (result.planning_context?.scenario.name === 'custom'
        ? result.planning_context.scenario.demand_increase_pct : null))
      : null,
    staff_unavailable: row.name === 'custom'
      ? (row.staff_unavailable ?? (result.planning_context?.scenario.name === 'custom'
        ? result.planning_context.scenario.staff_unavailable : null))
      : null,
    samples: row.samples,
  }))
}

export function setupFor(result: Simulation, plan?: Plan): TrailSetup {
  const limits = result.planning_context?.constraints
  const specs = scenarioSpecsFor(result)
  return {
    metric: result.target.metric,
    value: String(result.target.value),
    weeks: String(result.target.horizon_weeks),
    budget: limits?.budget_inr !== null && limits?.budget_inr !== undefined ? String(limits.budget_inr) : '',
    hiring: limits?.hiring_policy ?? 'no_permanent',
    maxStaff: limits?.max_temporary_staff != null ? String(limits.max_temporary_staff) : '',
    maxLead: limits?.max_lead_weeks != null ? String(limits.max_lead_weeks) : '',
    maxOvertime: limits?.max_overtime_hours != null ? String(limits.max_overtime_hours) : '',
    staff: String(plan?.temporary_staff || 4),
    scenarios: specs.map((row) => row.name),
    scenarioSpecs: specs,
    seed: result.run_meta.seed,
    mode: result.run_meta.mode,
    searchDepth: result.run_meta.search_depth ?? null,
    feasibleUntested: result.run_meta.feasible_untested,
  }
}

export function trailItemFor(result: Simulation, key: string | null, solution?: Solution, problem?: string): TrailItem | null {
  const plan = trailPlan(result)
  const rejected = plan ? undefined : trailRejectedPlan(result)
  if (!plan && !rejected && result.rejected.length === 0 && result.run_meta.status === 'complete') return null
  const activePlan = plan?.plan ?? rejected
  const exclusionReasons = plan ? [] : result.focus_plan_id
    ? (result.rejected.find((row) => row.plan.id === result.focus_plan_id)?.reasons ?? [])
    : Array.from(new Set(result.rejected.flatMap((row) => row.reasons)))
  return {
    result, key,
    planId: plan?.plan.id ?? rejected?.id ?? '',
    label: plan?.plan.label ?? (result.focus_plan_id && rejected ? rejected.label : 'No plans tested (' + result.rejected.length + ' excluded)'),
    verdict: verdictFor(result, plan, plan ? aggregateMeets(result, plan) : false),
    solution: result.focus_plan_id ? (solution ?? inferSolution(activePlan)) : undefined,
    problem,
    modeledCostInr: activePlan ? activePlan.modeled_cost_inr : null,
    exclusionReasons,
    setup: setupFor(result, activePlan),
  }
}

function conditionSignature(specs: TrailScenario[]) {
  return [...specs]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => [row.name, row.demand_increase_pct ?? '', row.staff_unavailable ?? ''].join(':'))
    .join('|')
}

function samplingSignature(specs: TrailScenario[]) {
  return [...specs]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => row.name + ':' + row.samples)
    .join('|')
}

/** How an earlier test differs from the active result. Empty means the two are directly comparable. */
export function trailDifferences(item: TrailItem, active: Simulation | null): string[] {
  if (!active) return []
  const changed: string[] = []
  const activeSetup = setupFor(active, trailPlan(active)?.plan ?? trailRejectedPlan(active))
  if (item.result.target.metric !== active.target.metric || item.result.target.value !== active.target.value) {
    changed.push('goal')
  }
  if (item.result.target.horizon_weeks !== active.target.horizon_weeks) changed.push('horizon')
  if (JSON.stringify(item.result.planning_context?.scope) !== JSON.stringify(active.planning_context?.scope)) {
    changed.push('department scope')
  }
  if (conditionSignature(item.setup.scenarioSpecs) !== conditionSignature(activeSetup.scenarioSpecs)) {
    changed.push('tested conditions')
  }
  if (item.setup.budget !== activeSetup.budget) changed.push('budget')
  if (item.setup.hiring !== activeSetup.hiring || item.setup.maxStaff !== activeSetup.maxStaff ||
      item.setup.maxLead !== activeSetup.maxLead || item.setup.maxOvertime !== activeSetup.maxOvertime) {
    changed.push('staffing limits')
  }
  const broadPair = !item.result.focus_plan_id && !active.focus_plan_id
  if (item.setup.mode !== activeSetup.mode || item.setup.seed !== activeSetup.seed ||
      samplingSignature(item.setup.scenarioSpecs) !== samplingSignature(activeSetup.scenarioSpecs) ||
      (broadPair && (item.setup.searchDepth !== activeSetup.searchDepth ||
        item.setup.feasibleUntested !== activeSetup.feasibleUntested))) {
    changed.push('sampling')
  }
  return changed
}
