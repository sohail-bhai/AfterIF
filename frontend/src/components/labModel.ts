import type { Simulation } from '../types'

export type ReviewView = 'brief' | 'crash'
export type ReviewTransfer = { planId: string | null; sourceTitle: HTMLElement | null; closeLab: () => void }

export function preferredPlan(result: Simulation) {
  return result.candidates.find((item) => item.plan.id === (result.qualifying_plan_id ?? result.closest_plan_id)) ??
    result.candidates[0]
}
