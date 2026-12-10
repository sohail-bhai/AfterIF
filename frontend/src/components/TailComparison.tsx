import { useState } from 'react'
import { AlertCircle } from 'lucide-react'
import { number } from '../api'
import type { Chart, PlanResult, Simulation } from '../types'
import { ChartCard } from './Charts'

export function TailComparison({ result, option, onEvidence }: {
  result: Simulation
  option: PlanResult
  onEvidence: (ids: string[]) => void
}) {
  const [compareId, setCompareId] = useState('')
  const optionMedian = option.outcome.median_wait_days
  const peers = result.candidates.filter((item) => item.plan.id !== option.plan.id && item.outcome.median_wait_days !== null)
    .sort((left, right) => {
      const distance = (item: PlanResult) => Math.abs((item.outcome.median_wait_days ?? 0) - (optionMedian ?? 0))
      return distance(left) - distance(right)
    }).slice(0, 8)
  const reference = peers.find((item) => item.plan.id === compareId) ?? result.baseline
  const referenceMedian = reference.outcome.median_wait_days
  const optionP90 = option.outcome.p90_wait_days
  const referenceP90 = reference.outcome.p90_wait_days
  const similar = optionMedian !== null && referenceMedian !== null && Math.abs(optionMedian - referenceMedian) <= 2
  const affected = option.cohorts.filter((item) => item.status === 'fail')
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
      {affected.length > 0 && <div className="tail-warning">
        <AlertCircle size={16} /> Access checks failed for {affected.map((item) => item.label).join(', ')}.
      </div>}
    </div>
    <ChartCard chart={chart} openEvidence={onEvidence} />
    {similar && optionP90 !== null && referenceP90 !== null && <p className="tail-note">
      The medians are within two days. P90 is {number.format(referenceP90)} days for the comparison and
      {' '}{number.format(optionP90)} days for the selected plan.
    </p>}
    {widest && Math.abs(widest.delta) >= .1 && <p className="tail-note">
      {widest.name} shows the largest P90 difference among source departments with complete matched samples
      ({number.format(widest.baseline)} → {number.format(widest.selected)} days).
      {' '}<button className="text-button" onClick={() => onEvidence(proof)}>Cohort proof</button>
    </p>}
  </div>
}
