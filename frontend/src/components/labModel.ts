import type { Simulation } from '../types'

export type ReviewView = 'brief' | 'crash'
export type ReviewTransfer = { planId: string | null; sourceTitle: HTMLElement | null; sourceModel: HTMLElement | null; closeLab: () => void }

export const closestTestedPlanLabel = 'Closest tested plan — not recommended'

export function preferredPlan(result: Simulation) {
  return result.candidates.find((item) => item.plan.id === (result.qualifying_plan_id ?? result.closest_plan_id)) ??
    result.candidates[0]
}

const CHECK_LABELS: Record<string, string> = {
  Effectiveness: 'Goal and service levels',
  Feasibility: 'Cost, hiring and start dates',
  Equity: 'Access across departments',
  Resilience: 'Demand and staffing changes',
  Evidence: 'Real-world evidence',
}

export const checkLabel = (name: string) => CHECK_LABELS[name] ?? name

type LayoutLink = { name: string; source: HTMLElement | null; target: () => HTMLElement | null }

export function shareLayout(name: string, source: HTMLElement | null, replace: () => HTMLElement | null, links: LayoutLink[] = []) {
  if (!source?.isConnected || !source.getClientRects().length || window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      typeof document.startViewTransition !== 'function' || document.visibilityState !== 'visible') {
    replace()
    return
  }
  const moving = links.filter((link) => link.source?.isConnected && link.source.getClientRects().length)
  let targets: { name: string; element: HTMLElement | null }[] = []
  for (const link of [{ name, source }, ...moving]) link.source!.style.viewTransitionName = link.name
  const transition = document.startViewTransition(() => {
    for (const link of [{ name, source }, ...moving]) link.source!.style.viewTransitionName = ''
    targets = [{ name, element: replace() }, ...moving.map((link) => ({ name: link.name, element: link.target() }))]
    for (const { name, element } of targets) if (element) element.style.viewTransitionName = name
  })
  transition.types?.add(name)
  const clear = () => {
    for (const { name, element } of targets) if (element?.style.viewTransitionName === name) element.style.viewTransitionName = ''
  }
  void transition.ready.catch(() => {})
  void transition.finished.then(clear, clear)
  return transition.updateCallbackDone
}
