import { useState } from 'react'
import { GitFork } from 'lucide-react'
import { number } from '../api'
import type { Chart, PlanResult, ScenarioName, Simulation } from '../types'
import { ChartCard } from './Charts'

export function FutureTrajectory({ result, selected, onEvidence }: {
  result: Simulation
  selected: PlanResult | undefined
  onEvidence: (ids: string[]) => void
}) {
  const [scenario, setScenario] = useState<ScenarioName | ''>('')
  const baseline = result.baseline.scenarios.find((item) => item.name === scenario) ?? result.baseline.scenarios[0]
  if (!baseline?.queue?.length) return null
  const plan = selected?.scenarios.find((item) => item.name === baseline.name)
  const uncertainty = (plan?.samples ?? 0) > 1
  const chart: Chart = {
    id: 'modeled-queue-' + baseline.name,
    type: 'line',
    title: 'Pending referrals across the horizon',
    x_key: 'label',
    period: { start: result.projected_start, end: result.projected_end },
    series: [
      { key: 'baseline', label: 'No action', unit: 'referrals' },
      ...(plan ? [{ key: 'plan', label: 'Selected plan', unit: 'referrals' }] : []),
      ...(uncertainty ? [{ key: 'p10', label: 'Plan P10', unit: 'referrals' }, { key: 'p90', label: 'Plan P90', unit: 'referrals' }] : []),
    ],
    rows: baseline.queue.map((point, index) => ({
      label: point.week ? 'Week ' + point.week : 'Opening',
      baseline: point.pending,
      plan: plan?.queue?.[index]?.pending ?? null,
      p10: plan?.queue?.[index]?.p10 ?? null,
      p90: plan?.queue?.[index]?.p90 ?? null,
    })),
    evidence_ids: [...result.baseline.evidence_ids, ...(selected?.evidence_ids ?? [])],
    data_kind: 'simulation',
    notes: [
      'Opening and week-end counts include every pending referral in the reporting cohort.',
      ...(uncertainty ? ['P10 and P90 show the empirical range across runs for this scenario.'] : []),
    ],
  }
  return <section className="future-stage" aria-labelledby="future-stage-heading">
    <div className="card paired-header">
      <div className="section-marker"><GitFork size={19} /><h2 id="future-stage-heading">Explore a paired future</h2></div>
      <label>Future scenario <select value={baseline.name} onChange={(event) => setScenario(event.target.value as ScenarioName)}>
        {result.baseline.scenarios.map((item) => <option key={item.name} value={item.name}>{item.label}</option>)}
      </select></label>
      <div className="future-branches">
        <div><small>Common opening queue</small><strong>{number.format(baseline.queue[0].pending)}</strong></div>
        <div><small>No action · end pending</small><strong>{number.format(baseline.outcome.pending)}</strong></div>
        {plan && selected && <div><small>{selected.plan.label} · end pending</small><strong>{number.format(plan.outcome.pending)}</strong></div>}
      </div>
    </div>
    <ChartCard chart={chart} openEvidence={onEvidence} />
  </section>
}
