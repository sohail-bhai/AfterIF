import type { Plan, PlanResult, QueuePoint, ScenarioName, Simulation } from '../../types'
import { colors } from '../../theme'
import { preferredPlan } from '../labModel'

export const ACTS = [
  { name: 'Assemble', title: 'One campus. One care pathway.', duration: 1750 },
  { name: 'Populate', title: 'Referrals converge on a shared queue.', duration: 1700 },
  { name: 'Branch', title: 'Copy the campus, keep the opening queue.', duration: 1750 },
  { name: 'Activate', title: 'Change the operation in each future.', duration: 1550 },
  { name: 'Evolve', title: 'Follow the queue through time.', duration: 3550 },
  { name: 'Stress-test', title: 'Compare queues under stress.', duration: 2450 },
  { name: 'Screen', title: 'Check which plans hold up.', duration: 1600 },
  { name: 'Decide', title: 'Bring the modeled decision into focus.', duration: 850 },
] as const

export const ACT_STARTS = ACTS.map((_, i) => ACTS.slice(0, i).reduce((time, act) => time + act.duration, 0))
export const LAST_ACT = ACTS.length - 1
export const FILM_END = ACT_STARTS[LAST_ACT] + ACTS[LAST_ACT].duration
export const STRESS_REOPEN = .17
export const PREVIEW_ENTRANCE_MS = 1050

export type Cursor = { act: number; fraction: number; time: number }
export function locate(time: number): Cursor {
  let act = LAST_ACT
  while (act > 0 && time < ACT_STARTS[act]) act--
  return { act, fraction: Math.min(1, (time - ACT_STARTS[act]) / ACTS[act].duration), time }
}

export type CampusRun = ReturnType<typeof campusRun>
export type ScenarioSample = PlanResult['scenarios'][number]

function searchGroups(result: Simulation, shown: PlanResult[]) {
  const featured = new Set(shown.map(({ plan }) => plan.id))
  const marks = (plans: { plan: Plan }[]) => plans.map(({ plan }) => ({ name: plan.label, featured: featured.has(plan.id) }))
  return [
    { label: 'Excluded', color: colors['amber-light'], marks: marks(result.rejected) },
    { label: 'Non-qualifying', color: colors['slate-light'], marks: marks(result.candidates.filter(({ eligible }) => !eligible)) },
    { label: 'Qualifying', color: colors['success-light'], marks: marks(result.candidates.filter(({ eligible }) => eligible)) },
    { label: 'Feasible, untested', color: colors['lab-muted'], marks: Array.from({ length: result.run_meta.feasible_untested },
      () => ({ name: 'Feasible, untested intervention', featured: false })) },
  ]
}

export function campusRun(result: Simulation) {
  const choice = preferredPlan(result)
  const remaining = result.candidates.filter((candidate) => candidate !== choice)
  const contrast = remaining.find((candidate) => candidate.guardrails.some((guard) => guard.status === 'fail')) ?? remaining[0]
  const plans = [result.baseline, ...(choice ? [choice] : []), ...(contrast ? [contrast] : [])]
  const reference = result.baseline.scenarios.find(({ name }) => name === 'normal') ?? result.baseline.scenarios[0]
  const shocks = (choice ?? result.baseline).scenarios.filter(({ name }) => name !== reference?.name && name !== 'normal' &&
    result.baseline.scenarios.some((scenario) => scenario.name === name))
  const higherDemand = shocks.filter(({ outcome }) => outcome.arrivals > (reference?.outcome.arrivals ?? 0))
  const stress = (higherDemand.length ? higherDemand : shocks)
    .sort((a, b) => a.target_fraction - b.target_fraction || b.outcome.pending - a.outcome.pending)[0]
  const opening = result.run_meta.opening_pending ?? reference?.queue?.find(({ week }) => week === 0)?.pending ?? null
  const horizon = result.target.horizon_weeks
  const worlds = plans.map((plan) => {
    const normalSample = plan.scenarios.find(({ name }) => name === reference?.name)
    const stressSample = plan.scenarios.find(({ name }) => name === stress?.name)
    return {
      plan, reference: normalSample, stress: stressSample,
      referencePoints: availablePoints(normalSample, opening, horizon),
      stressPoints: availablePoints(stressSample, opening, horizon),
      failed: plan.guardrails.filter(({ status }) => status === 'fail'),
    }
  })
  const samples = worlds.flatMap(({ reference, stress }) => [reference, stress])
  const allSamples = [result.baseline, ...result.candidates].flatMap(({ scenarios }) => scenarios)
  return {
    result, choice, opening, worlds, reference, stress, alternatives: remaining,
    searchGroups: searchGroups(result, plans), horizon,
    maximum: Math.max(1, opening ?? 0, ...samples.flatMap((sample) =>
      sample ? [sample.outcome.pending, ...(sample.queue ?? []).map(({ pending }) => pending)] : [])),
    maximumSlots: Math.max(1, ...allSamples.map(({ outcome }) => outcome.available_slots)),
    maximumArrivals: Math.max(1, ...allSamples.map(({ outcome }) => outcome.arrivals)),
  }
}

export type InspectionSelection = {
  scenario: ScenarioName
  week: number
  alternative: string
  focus: number | null
}

export function initialInspection(run: CampusRun): InspectionSelection {
  return {
    scenario: run.reference?.name ?? 'normal', week: run.horizon,
    alternative: run.worlds[2]?.plan.plan.id ?? '', focus: null,
  }
}

function availablePoints(sample: ScenarioSample | undefined, opening: number | null, horizon: number) {
  const points = (sample?.queue ?? []).map(({ week, pending }) => ({ week, pending }))
  if (opening !== null && !points.some(({ week }) => week === 0)) points.unshift({ week: 0, pending: opening })
  if (sample && !points.some(({ week }) => week === horizon)) points.push({ week: horizon, pending: sample.outcome.pending })
  return points
}

export function inspectionMaximum(run: CampusRun) {
  let maximum = Math.max(run.opening ?? 0, 1)
  for (const plan of [run.result.baseline, ...run.result.candidates]) {
    for (const sample of plan.scenarios) {
      maximum = Math.max(maximum, sample.outcome.pending)
      for (const { pending } of sample.queue ?? []) maximum = Math.max(maximum, pending)
    }
  }
  return maximum
}

export type InspectionFrame = ReturnType<typeof inspectRun>
export function inspectRun(run: CampusRun, selection: InspectionSelection, maximum: number) {
  const alternative = run.alternatives.find(({ plan }) => plan.id === selection.alternative)
  const plans = [run.result.baseline, ...(run.choice ? [run.choice] : []), ...(alternative ? [alternative] : [])]
  const worlds = plans.map((plan) => {
    const sample = plan.scenarios.find(({ name }) => name === selection.scenario)
    const points = availablePoints(sample, run.opening, run.horizon)
    return { plan, sample, points, pending: points.find(({ week }) => week === selection.week)?.pending ?? null }
  })
  return {
    ...selection, worlds, maximum, opening: run.opening, horizon: run.horizon,
    label: run.result.baseline.scenarios.find(({ name }) => name === selection.scenario)?.label ?? 'Reference scenario',
  }
}

export function simulatedWeek(cursor: Cursor, horizon: number, hasStress: boolean) {
  if (cursor.act < 4) return 0
  // Hold the normal endpoint before opening the separate stress trajectory.
  if (cursor.act === 4) return Math.min(horizon, cursor.fraction / .72 * horizon)
  if (cursor.act === 5 && hasStress) return Math.min(horizon, Math.max(0, (cursor.fraction - STRESS_REOPEN) / .64 * horizon))
  return horizon
}

export function compactChoice({ act, fraction }: Cursor) {
  if (act < 3) return 0
  if (act === 3) return Math.min(1, fraction / .44)
  if (act === 4) return Math.max(0, 1 - fraction / .48)
  if (act === 5) return Math.min(1, Math.max(0, (fraction - .46) / .43))
  return 1
}

function queueAt(points: Pick<QueuePoint, 'week' | 'pending'>[], week: number) {
  const following = points.findIndex((point) => point.week >= week)
  if (following < 0) return null
  if (points[following].week === week) return points[following].pending
  if (following === 0) return null
  const left = points[following - 1]
  const right = points[following]
  if (right.week - left.week !== 1) return null
  return left.pending + (right.pending - left.pending) * (week - left.week) / (right.week - left.week)
}

export function playbackSample(run: CampusRun, world: CampusRun['worlds'][number], act: number) {
  return act >= 5 && run.stress ? world.stress : world.reference
}

export function displayedQueue(run: CampusRun, world: CampusRun['worlds'][number], act: number, week: number) {
  if (act < 4 || week === 0) return run.opening
  const points = act >= 5 && run.stress ? world.stressPoints : world.referencePoints
  return queueAt(points, week)
}

export function planChanges(plan: Plan) {
  return [
    plan.temporary_staff ? plan.temporary_staff + ' temporary staff' : '',
    plan.recover_slots ? 'Slot recovery' : '',
    plan.expedite_intake ? 'Expedited intake' : '',
  ].filter(Boolean)
}
