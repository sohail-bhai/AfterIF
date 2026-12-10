import { useState } from 'react'
import { number } from '../api'
import type { Chart, PlanResult, Simulation } from '../types'
import { ChartCard } from './Charts'
import { LongWaitTails } from './LongWaitTails'

export function TailComparison({ result, option, onEvidence }: {
  result: Simulation
  option: PlanResult
  onEvidence: (ids: string[]) => void
}) {
  const [compareId, setCompareId] = useState<string | null>(null)
  const [showChart, setShowChart] = useState(false)
  const optionMedian = option.outcome.median_wait_days
  const peers = result.candidates.filter((item) => item.plan.id !== option.plan.id && item.outcome.median_wait_days !== null)
    .sort((left, right) => {
      const distance = (item: PlanResult) => Math.abs((item.outcome.median_wait_days ?? 0) - (optionMedian ?? 0))
      return distance(left) - distance(right)
    }).slice(0, 8)
  const intakePeer = option.plan.recover_slots && !option.plan.expedite_intake ? peers.find(({ plan }) =>
    plan.temporary_staff === option.plan.temporary_staff && plan.expedite_intake && !plan.recover_slots) : undefined
  const reference = (compareId === null ? intakePeer ?? peers[0] : peers.find((item) => item.plan.id === compareId)) ?? result.baseline
  const referenceMedian = reference.outcome.median_wait_days
  const optionP90 = option.outcome.p90_wait_days
  const referenceP90 = reference.outcome.p90_wait_days
  const medianGap = optionMedian !== null && referenceMedian !== null ? Math.abs(optionMedian - referenceMedian) : null
  const sampleCount = result.run_meta.screening_futures
  const measured = option.cohorts.flatMap((item) => {
    if (sampleCount == null || item.paired_runs !== sampleCount || item.plan_p90_days == null) return []
    const peer = reference.cohorts.find((entry) => entry.department === item.department)
    const base = reference === result.baseline ? item.baseline_p90_days :
      peer?.paired_runs === sampleCount ? peer?.plan_p90_days : null
    if (base == null) return []
    return [{ name: item.label, baseline: base, selected: item.plan_p90_days, delta: item.plan_p90_days - base }]
  })
  const widest = measured.reduce<typeof measured[number] | undefined>(
    (max, row) => !max || Math.abs(row.delta) > Math.abs(max.delta) ? row : max, undefined,
  )
  const proof = [...reference.evidence_ids, ...option.evidence_ids]
  const chart: Chart = {
    id: 'completed-wait-tail', type: 'bar', title: 'Typical waits and the long-wait tail', x_key: 'label',
    series: [{ key: 'median', label: 'Median', unit: 'days' }, { key: 'p90', label: 'P90', unit: 'days' }],
    rows: [
      { label: 'Comparison', median: referenceMedian, p90: referenceP90 },
      { label: 'Selected plan', median: optionMedian, p90: optionP90 },
    ],
    evidence_ids: proof, period: { start: result.projected_start, end: result.projected_end }, data_kind: 'simulation',
    notes: ['Completed first visits across the full horizon. Pending ages and completion rates appear below.'],
  }
  return <div className="tail-comparison">
    <div className="tail-heading">
      <label>Compare tail with <select value={reference.plan.id} onChange={(event) => setCompareId(event.target.value)}>
        <option value={result.baseline.plan.id}>No action</option>
        {peers.map((item) => <option key={item.plan.id} value={item.plan.id}>{item.plan.label}</option>)}
      </select></label>
      {intakePeer && reference !== intakePeer && <button type="button" className="button secondary compare-intake"
        onClick={() => setCompareId(intakePeer.plan.id)}>Compare expedited intake</button>}
      {medianGap !== null && medianGap <= 2 && <p className="tail-note">Completed-visit medians are {number.format(medianGap)} days apart.</p>}
    </div>
    <LongWaitTails key={reference.plan.id + ':' + option.plan.id} reference={reference} plan={option} onEvidence={() => onEvidence(proof)} />
    <details className="comparison-details tail-chart-details" onToggle={(event) => setShowChart(event.currentTarget.open)}>
      <summary>Median and P90 chart</summary>
      {showChart && <ChartCard chart={chart} openEvidence={onEvidence} />}
      {widest && Math.abs(widest.delta) >= .1 && <p className="tail-note">
        {widest.name} shows the largest P90 difference among source departments with complete matched samples
        ({number.format(widest.baseline)} → {number.format(widest.selected)} days).
        {' '}<button className="text-button" onClick={() => onEvidence(proof)}>Cohort proof</button>
      </p>}
    </details>
  </div>
}
