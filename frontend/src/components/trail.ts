import { aggregateMeets, verdictFor, type Solution, type Verdict } from './solutions'
import type { GoalMetric, PlanResult, ScenarioName, Simulation } from '../types'

/** The planning settings a completed test used. They travel with the result, never with the current form. */
export type TrailSetup = {
  metric: GoalMetric
  value: string
  weeks: string
  budget: string
  hiring: 'no_permanent' | 'any' | 'none'
  staff: string
  scenarios: ScenarioName[]
}

export type TrailItem = {
  result: Simulation
  key: string | null
  label: string
  verdict: Verdict
  planId: string
  solution?: Solution
  problem?: string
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

export function setupFor(result: Simulation, plan: PlanResult): TrailSetup {
  const limits = result.planning_context?.constraints
  return {
    metric: result.target.metric,
    value: String(result.target.value),
    weeks: String(result.target.horizon_weeks),
    budget: limits?.budget_inr !== null && limits?.budget_inr !== undefined ? String(limits.budget_inr) : '',
    hiring: limits?.hiring_policy ?? 'no_permanent',
    staff: String(plan.plan.temporary_staff || 4),
    scenarios: plan.scenarios.map((row) => row.name),
  }
}

export function trailItemFor(result: Simulation, key: string | null, solution?: Solution, problem?: string): TrailItem | null {
  const plan = trailPlan(result)
  if (!plan) return null
  return {
    result, key, planId: plan.plan.id,
    label: plan.plan.label,
    verdict: verdictFor(result, plan, aggregateMeets(result, plan)),
    solution: result.focus_plan_id ? solution : undefined,
    problem,
    setup: setupFor(result, plan),
  }
}

/** How an earlier test differs from the active result. Empty means the two are directly comparable. */
export function trailDifferences(item: TrailItem, active: Simulation | null): string[] {
  if (!active) return []
  const changed: string[] = []
  if (item.result.target.metric !== active.target.metric || item.result.target.value !== active.target.value) {
    changed.push('goal')
  }
  if (item.result.target.horizon_weeks !== active.target.horizon_weeks) changed.push('horizon')
  if (JSON.stringify(item.result.planning_context?.scope) !== JSON.stringify(active.planning_context?.scope)) {
    changed.push('department scope')
  }
  const activeScenarios = (trailPlan(active)?.scenarios ?? []).map((row) => row.name).join()
  if (item.setup.scenarios.join() !== activeScenarios) changed.push('tested conditions')
  const activeBudget = active.planning_context?.constraints.budget_inr
  if (item.setup.budget !== (activeBudget !== null && activeBudget !== undefined ? String(activeBudget) : '')) {
    changed.push('budget')
  }
  return changed
}
