import { useId, useMemo, useState } from 'react'
import { ArrowRight, ReceiptText } from 'lucide-react'
import { number, rupees } from '../api'
import type { GoalMetric, Outcome, Plan, PlanResult, ScenarioName, Simulation } from '../types'
import { campusThumbnail, type CampusSnapshot } from './campus/site'
import { completedLateShare } from './LongWaitTails'
import { checkLabel } from './labModel'

export const frontierMetrics = {
  median_first_wait_days: { key: 'final_four_week_median_days', label: 'Typical wait near the end', unit: ' days' },
  p90_wait_days: { key: 'final_four_week_p90_days', label: 'First wait for 9 in 10 near the end', unit: ' days' },
  backlog_end: { key: 'pending', label: 'Referrals still waiting', unit: ' referrals' },
  overdue_rate: { key: 'overdue_rate', label: 'Share of all referrals still overdue', unit: '%' },
} satisfies Record<GoalMetric, { key: keyof Outcome; label: string; unit: string }>

type Point = { plan: Pick<Plan, 'modeled_cost_inr'>; value: number }

export function nonDominated<T extends Point>(points: T[]) {
  return points.filter((point) => !points.some((other) => {
    const cost = point.plan.modeled_cost_inr
    const otherCost = other.plan.modeled_cost_inr
    return otherCost <= cost && other.value <= point.value && (otherCost < cost || other.value < point.value)
  }))
}

type Mark = 'qualified' | 'tested' | 'excluded' | 'reference' | 'outside'
const LABELS: Record<Mark, string> = {
  qualified: 'Qualified', tested: 'Did not qualify', excluded: 'Excluded before testing', reference: 'No action',
  outside: 'Outside the tested set',
}
type Entry = { plan: Plan; status: Mark; value: number | null; tested?: PlanResult; reasons?: string[] }

export const MAX_BUDGET_INR = 10_000_000

export function effectiveBudget(result: Simulation) {
  // An empty budget means no cap. Do not invent an illustrative limit for the chart or the challenge.
  return result.planning_context ? result.planning_context.constraints.budget_inr : null
}

function axis(maximum: number) {
  const rough = Math.max(1, maximum) / 4
  const unit = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 10].find((size) => size * unit >= rough) ?? 10) * unit
  return Array.from({ length: 5 }, (_, index) => index * step)
}

const COST_ROW_HEIGHT = 26

function costRail(entries: Entry[], maximum: number) {
  const lastCostByRow: number[] = []
  const gap = maximum * .1
  const marks = [...entries].sort((a, b) => a.plan.modeled_cost_inr - b.plan.modeled_cost_inr).map((entry) => {
    const cost = entry.plan.modeled_cost_inr
    const free = lastCostByRow.findIndex((last) => cost - last >= gap)
    const row = free === -1 ? lastCostByRow.length : free
    lastCostByRow[row] = cost
    return { entry, row }
  })
  return { marks, height: Math.max(1, lastCostByRow.length) * COST_ROW_HEIGHT }
}

const days = (value: number | null) => value === null ? 'Unavailable' : number.format(value) + ' days'

function CampusFigure({ plan, label, outcome, frame }: {
  plan: Plan
  label: string
  outcome?: Outcome
  frame: Omit<CampusSnapshot, 'outcome'>
}) {
  const { opening, horizon, maximumPending, maximumSlots } = frame
  const src = useMemo(() => campusThumbnail(plan, outcome && {
    outcome, opening, horizon, maximumPending, maximumSlots,
  }, 'wellbeing'), [plan, outcome, opening, horizon, maximumPending, maximumSlots])
  const used = outcome ? Math.max(0, outcome.available_slots - outcome.unused_slots) : 0
  return <figure className="frontier-campus-figure" aria-label={label}>
    <figcaption>{label}</figcaption>
    <div className="frontier-campus-image" data-layout-only={!outcome || undefined}>
      {src && <img key={src} src={src} alt="" width="560" height="336" />}
      {!outcome && <span>Layout only</span>}
    </div>
    {outcome ? <dl className="frontier-campus-observations">
      <div>
        <dt>Waiting at week {horizon}</dt>
        <dd>{number.format(outcome.pending)}<div className="frontier-campus-meter" aria-hidden="true">
          <i className="frontier-queue-fill" style={{ width: outcome.pending / maximumPending * 100 + '%' }} />
          {opening !== null && <b style={{ left: opening / maximumPending * 100 + '%' }} />}
        </div></dd>
      </div>
      <div>
        <dt>Unused appointment slots</dt>
        <dd>{number.format(outcome.unused_slots)} <small>of {number.format(outcome.available_slots)}</small>
          <div className="frontier-campus-meter" aria-hidden="true">
            <i className="frontier-slot-used" style={{ width: used / maximumSlots * 100 + '%' }} />
            <i className="frontier-slot-open" style={{ width: outcome.unused_slots / maximumSlots * 100 + '%' }} />
          </div>
        </dd>
      </div>
    </dl> : <p className="frontier-campus-unavailable">No projection for this plan in the active run.</p>}
  </figure>
}

function CampusComparison({ entry, result, condition, onCondition }: {
  entry: Entry; result: Simulation; condition?: ScenarioName; onCondition: (value: ScenarioName) => void
}) {
  const scenarios = result.baseline.scenarios
  const sample = scenarios.find(({ name }) => name === condition)
  const other = entry.tested?.scenarios.find(({ name }) => name === condition)
  const frame = useMemo(() => {
    const opening = result.run_meta.opening_pending ??
      result.baseline.scenarios.flatMap(({ queue }) => queue ?? []).find(({ week }) => week === 0)?.pending ?? null
    const outcomes = [result.baseline, ...result.candidates].flatMap(({ outcome, scenarios }) =>
      [outcome, ...scenarios.map((scenario) => scenario.outcome)])
    return {
      opening, horizon: result.target.horizon_weeks,
      maximumPending: Math.max(1, opening ?? 0, ...outcomes.map(({ pending }) => pending)),
      maximumSlots: Math.max(1, ...outcomes.map(({ available_slots }) => available_slots)),
    }
  }, [result])
  const baseline = sample?.outcome ?? (!condition ? result.baseline.outcome : undefined)
  const compared = other?.outcome ?? (!condition ? entry.tested?.outcome : undefined)
  return <section className="frontier-campus" aria-label="Wellbeing centre comparison">
    <header className="frontier-campus-head">
      <div><h4>Wellbeing centre</h4><p>Modeled end of week {frame.horizon}</p></div>
      {scenarios.length > 1 ? <label>Campus condition
        <select value={condition} onChange={(event) => onCondition(event.target.value as ScenarioName)}>
          {scenarios.map(({ name, label }) => <option key={name} value={name}>{label}</option>)}
        </select>
      </label> : sample && <p className="frontier-campus-condition">{sample.label}</p>}
    </header>
    <div className="frontier-campus-pair" data-paired={entry.status !== 'reference' || undefined}>
      <CampusFigure plan={result.baseline.plan} label="No action" outcome={baseline} frame={frame} />
      {entry.status !== 'reference' && <CampusFigure plan={entry.plan} label="Inspected plan" outcome={compared} frame={frame} />}
    </div>
    <p className="frontier-campus-key">
      <span>Representative queues on a shared scale</span>
      {frame.opening !== null && <span className="frontier-opening-key">Opening queue</span>}
      <span>Slots cover all {frame.horizon} weeks</span>
    </p>
  </section>
}

function ProjectedMetrics({ plan, goal }: { plan: PlanResult; goal: GoalMetric }) {
  const { outcome } = plan
  const metric = frontierMetrics[goal]
  const selectedValue = outcome[metric.key]
  const weakest = plan.scenarios.reduce<PlanResult['scenarios'][number] | undefined>(
    (current, sample) => !current || sample.target_fraction < current.target_fraction ? sample : current, undefined)
  return <dl className="frontier-values">
    {goal !== 'median_first_wait_days' && goal !== 'backlog_end' && <div>
      <dt>{metric.label}</dt><dd>{selectedValue === null ? 'Unavailable' : number.format(selectedValue) + metric.unit}</dd>
    </div>}
    <div><dt>Median near the end</dt><dd>{days(outcome.final_four_week_median_days)}</dd></div>
    <div><dt>Still waiting at the end</dt><dd>{number.format(outcome.pending)}</dd></div>
    <div><dt>Lowest goal and service pass rate</dt><dd>{weakest ?
      number.format(weakest.target_fraction * 100) + '% · ' + weakest.label : 'Unavailable'}</dd></div>
    <div><dt>Completed first visits over 21 days</dt><dd>{outcome.served > 0 ?
      number.format(completedLateShare(outcome)) + '% of completed visits' : 'Unavailable'}</dd></div>
    <div><dt>Still waiting over 21 days</dt><dd>{number.format(outcome.pending_over_21)} referrals</dd></div>
  </dl>
}

function independentMisses(result: Simulation, tested?: PlanResult) {
  const value = result.evidence.find((entry) => tested?.evidence_ids.includes(entry.id))?.value
  if (!value || typeof value !== 'object' || !('independent_check' in value)) return []
  const check = value.independent_check
  if (!check || typeof check !== 'object' || !('guardrails' in check) || !Array.isArray(check.guardrails)) return []
  return check.guardrails.flatMap((gate: unknown) => {
    if (!gate || typeof gate !== 'object' || !('name' in gate) || !('status' in gate) || !('explanation' in gate)) return []
    const { name, status, explanation } = gate
    return typeof name === 'string' && name !== 'Evidence' && typeof explanation === 'string' &&
      (status === 'fail' || status === 'not_assessed') ? [{ name, status, explanation }] : []
  })
}

function Selection({ entry, reference, result, onEvidence, condition, onCondition }: {
  entry: Entry; reference?: Simulation; result: Simulation; onEvidence: (ids: string[]) => void
  condition?: ScenarioName; onCondition: (value: ScenarioName) => void
}) {
  const tested = entry.tested
  const saved = (entry.status === 'excluded' || entry.status === 'outside') && reference?.run_meta.status === 'complete' ?
    reference.candidates.find((item) => item.plan.id === entry.plan.id && item.eligible) : undefined
  const checks = tested?.guardrails.filter((check) => check.status !== 'pass' && check.name !== 'Evidence') ?? []
  const independent = independentMisses(result, tested).filter((check) =>
    !checks.some((screened) => screened.name === check.name && screened.status === check.status))
  const primary = checks[0] ?? independent[0]
  const earlierBudget = reference ? effectiveBudget(reference) : null
  const metric = frontierMetrics[result.target.metric]
  const budget = effectiveBudget(result)
  const excess = budget === null ? 0 : entry.plan.modeled_cost_inr - budget
  const exclusion = excess > 0 ? 'Modeled cost exceeds the tested budget by ' + rupees.format(excess) + '.' : entry.reasons?.[0]
  return <article className="frontier-inspector" aria-label="Candidate details">
    <CampusComparison entry={entry} result={result} condition={condition} onCondition={onCondition} />
    <div className="frontier-decision-check" data-status={entry.status}>
      <div className="frontier-inspector-head" aria-live="polite">
        <span className="frontier-status" data-status={entry.status}><i />{LABELS[entry.status]}</span>
        <h4>{entry.plan.label}</h4>
        <p className="frontier-inspector-measures">
          <span><strong>{rupees.format(entry.plan.modeled_cost_inr)}</strong> modeled cost</span>
          {entry.value !== null && <span><strong>{number.format(entry.value)}{metric.unit}</strong> projected</span>}
        </p>
      </div>
      {entry.status === 'excluded' && exclusion && <p className="frontier-finding">{exclusion}</p>}
      {entry.status === 'qualified' && <p className="frontier-finding">Passed the goal, service, access and resilience checks in this run.</p>}
      {entry.status === 'reference' && <p className="frontier-finding">Reference projection if the service continues as it is.</p>}
      {entry.status === 'outside' && <p className="frontier-finding">This plan was outside the search at the revised budget.</p>}
      {entry.status === 'tested' && <p className="frontier-finding">{primary ?
        <><strong>{checkLabel(primary.name)} · {primary.status === 'fail' ? 'Failed' : 'Unassessed'}</strong> {primary.explanation}</> :
        'Qualification was unconfirmed by the independent seed check.'}</p>}
      <div key={entry.plan.id}>
        {((entry.reasons?.length ?? 0) > 1 || checks.length + independent.length > 1) && <details className="comparison-details">
          <summary>All checks blocking qualification</summary>
          <ul className="frontier-inspector-checks">{entry.reasons?.map((reason) => <li key={reason}>{reason}</li>)}
            {checks.map((check) => <li key={check.name}>
              <b>{checkLabel(check.name)} · {check.status === 'fail' ? 'Failed' : 'Unassessed'}</b> {check.explanation}
            </li>)}{independent.map((check) => <li key={'independent:' + check.name}>
              <b>Independent check · {checkLabel(check.name)}</b> {check.explanation}
            </li>)}</ul>
        </details>}
        {tested && <details className="comparison-details">
          <summary>Waiting outcomes and resilience</summary>
          <ProjectedMetrics plan={tested} goal={result.target.metric} />
        </details>}
        {saved && reference && <details className="comparison-details">
          <summary>Earlier validated projection</summary>
          <p className="subtle">From the earlier {reference.target.horizon_weeks}-week run with {earlierBudget === null ?
            (reference.planning_context ? 'no budget cap' : 'its recorded budget') : rupees.format(earlierBudget)} and its own assumptions.</p>
          <ProjectedMetrics plan={saved} goal={reference.target.metric} />
          <button type="button" className="text-button" onClick={() => onEvidence(saved.evidence_ids)}><ReceiptText size={15} /> View earlier evidence</button>
        </details>}
        <button type="button" className="text-button" onClick={() => onEvidence(tested?.evidence_ids ?? result.baseline.evidence_ids)}>
          <ReceiptText size={15} /> {tested ? 'View plan evidence' : 'View current run assumptions'}
        </button>
      </div>
    </div>
  </article>
}

function validBudget(value: string | null) {
  if (value == null || value.trim() === '') return null
  const amount = Number(value)
  return Number.isInteger(amount) && amount >= 0 && amount <= MAX_BUDGET_INR ? amount : null
}

export function DecisionFrontier({ result, reference, selected, onSelect, onEvidence, onTestBudget, resumedPlan, returnedPlan, initialCondition }: {
  result: Simulation; reference?: Simulation; selected: string | null; onSelect: (id: string) => void
  onEvidence: (ids: string[]) => void; onTestBudget?: (budget: number, planId: string, condition?: ScenarioName) => void
  resumedPlan?: string; returnedPlan?: string | null; initialCondition?: ScenarioName
}) {
  const budgetHelp = useId()
  const [draft, setDraft] = useState<string | null>(null)
  const [condition, setCondition] = useState(() => {
    const scenarios = result.baseline.scenarios
    return scenarios.find(({ name }) => name === initialCondition)?.name ??
      scenarios.find(({ name }) => name === 'high_demand')?.name ?? scenarios[0]?.name
  })
  const metric = frontierMetrics[result.target.metric]
  const budget = effectiveBudget(result)
  const canPreviewBudget = Boolean(onTestBudget && result.planning_context)
  const proposed = canPreviewBudget ? validBudget(draft) : null
  const changed = proposed !== null && proposed !== budget
  const entries = useMemo<Entry[]>(() => {
    const current: Entry[] = [
      { plan: result.baseline.plan, status: 'reference', tested: result.baseline, value: result.baseline.outcome[metric.key] },
      ...result.candidates.map((tested): Entry => ({
        plan: tested.plan, status: tested.eligible ? 'qualified' : 'tested', value: tested.outcome[metric.key], tested,
      })),
      ...result.rejected.map(({ plan, reasons }): Entry => ({ plan, reasons, status: 'excluded', value: null })),
    ]
    if (reference && resumedPlan && !current.some(({ plan }) => plan.id === resumedPlan)) {
      const earlier = [...reference.candidates, ...reference.rejected].find(({ plan }) => plan.id === resumedPlan)
      if (earlier) current.push({ plan: earlier.plan, status: 'outside', value: null })
    }
    return current
  }, [result, metric.key, reference, resumedPlan])
  const points = entries.filter((entry): entry is Entry & Point => entry.value !== null)
  const costOnly = entries.filter(({ value }) => value === null)
  const hasReturn = points.some(({ plan }) => plan.id === returnedPlan)
  const edge = nonDominated(points.filter(({ status }) => status !== 'reference'))
    .sort((a, b) => a.plan.modeled_cost_inr - b.plan.modeled_cost_inr || a.value - b.value)
  const edgeIds = new Set(edge.map(({ plan }) => plan.id))
  const inspected = entries.find(({ plan }) => plan.id === selected) ??
    entries.find(({ plan }) => plan.id === (result.qualifying_plan_id ?? result.closest_plan_id)) ?? entries[0]
  const costTicks = axis(Math.max(...entries.map(({ plan }) => plan.modeled_cost_inr)))
  const costMaximum = costTicks[4]
  const rail = costRail(costOnly, costMaximum)
  const outcomeTicks = axis(Math.max(result.target.value, ...points.map(({ value }) => value)))
  const x = (cost: number) => Math.min(cost / costMaximum, 1) * 100
  const y = (value: number) => 100 - (value / outcomeTicks[4]) * 100
  const previewGap = proposed === null ? 0 : inspected.plan.modeled_cost_inr - proposed
  const sliderValue = Math.min(proposed ?? budget ?? costMaximum, costMaximum)

  function dot(entry: Entry, row?: number) {
    const { plan, status, value } = entry
    const label = plan.label + (status === 'reference' ? '' : ' · ' + LABELS[status]) + ' · ' + rupees.format(plan.modeled_cost_inr) +
      (value === null ? '' : ' · ' + number.format(value) + metric.unit)
    return <button type="button" key={plan.id} className="frontier-point" title={label} aria-label={label}
      aria-pressed={inspected.plan.id === plan.id} tabIndex={inspected.plan.id === plan.id ? 0 : -1}
      data-status={status} data-frontier={edgeIds.has(plan.id) || undefined}
      data-returned={row === undefined && returnedPlan === plan.id || undefined}
      style={{ left: x(plan.modeled_cost_inr) + '%', top: row === undefined && value !== null ?
        y(value) + '%' : ((row ?? 0) + .5) * COST_ROW_HEIGHT + 'px' }}
      onClick={() => onSelect(plan.id)}><i /></button>
  }

  return <section className="decision-frontier" id="decision-frontier" aria-label="Intervention frontier" tabIndex={-1}>
    <header><h3>Compare cost and impact</h3><p>Choose a plan to compare its wellbeing centre and see which checks it passed.</p></header>
    <div className="frontier-layout">
      <div className="frontier-figure">
        <h4 className="frontier-axis-title">Projected {metric.label.toLowerCase()} <span>({metric.unit.trim()})</span></h4>
        <div className="frontier-legend" aria-label="Plot legend">
          {Object.entries(LABELS).filter(([status]) => status !== 'outside' || costOnly.some((entry) => entry.status === 'outside'))
            .map(([status, name]) => <span className="frontier-status" key={status} data-status={status}><i />{name}</span>)}
        </div>
        <div className="frontier-conditions">
          <span data-guide="goal">Goal <b>≤ {number.format(result.target.value)}{metric.unit}</b></span>
          {budget !== null ? <span data-guide="tested">Tested budget <b>{rupees.format(budget)}</b>
            {budget > costMaximum && ' · off scale'}</span> : <span className="frontier-no-cap">No budget cap</span>}
        </div>
        <div className="frontier-graph" data-budget-editable={canPreviewBudget || undefined} role="group" aria-label="Plot of cost and selected outcome">
          <div className="frontier-field">
            {outcomeTicks.map((tick) => <div className="frontier-grid-line" style={{ top: y(tick) + '%' }} key={tick}><span>{number.format(tick)}</span></div>)}
            <div className="frontier-goal" aria-hidden="true" style={{ top: y(result.target.value) + '%' }} />
            {budget !== null && <div className="frontier-budget" aria-hidden="true" style={{ left: x(budget) + '%' }} />}
            {changed && <div className="frontier-budget" data-preview aria-hidden="true" style={{ left: x(proposed) + '%' }} />}
            {edge.length > 1 && <svg className="frontier-edge" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
              <polyline points={edge.map((point) => x(point.plan.modeled_cost_inr) + ',' + y(point.value)).join(' ')} vectorEffect="non-scaling-stroke" />
            </svg>}
            {points.map((point) => dot(point))}
            {canPreviewBudget && <input type="range" className="frontier-budget-handle"
              min={0} max={costMaximum} step={1} value={sliderValue}
              aria-label="Drag the budget line" aria-valuetext={rupees.format(sliderValue)}
              aria-describedby={budgetHelp} onChange={(event) => setDraft(event.target.value)} />}
          </div>
          {(costOnly.length > 0 || hasReturn) && <><p className="frontier-exclusion-label">Cost only · no projected outcome</p>
            <div className="frontier-exclusions" aria-label="Plans with recorded cost only" style={{ height: rail.height }}>
              {budget !== null && <div className="frontier-budget" aria-hidden="true" style={{ left: x(budget) + '%' }} />}
              {changed && <div className="frontier-budget" data-preview aria-hidden="true" style={{ left: x(proposed) + '%' }} />}
              {rail.marks.map(({ entry, row }) => dot(entry, row))}
            </div>
          </>}
          <div className="frontier-cost-ticks" aria-hidden="true">{costTicks.map((tick) =>
            <span style={{ left: x(tick) + '%' }} key={tick}>{rupees.format(tick)}</span>)}</div>
        </div>
        <p className="frontier-x-label">Modeled cost</p>
        <label className="frontier-picker">Inspect a plan
          <select value={inspected.plan.id} onChange={(event) => onSelect(event.target.value)}>
            {entries.map(({ plan, status }) => <option key={plan.id} value={plan.id}>{plan.label} · {LABELS[status]}</option>)}
          </select>
        </label>
        {canPreviewBudget && <div className="frontier-budget-console" role="group" aria-label="Budget preview">
          <div className="frontier-budget-inputs">
            <label>Preview budget (₹)
              <input type="number" min={0} max={MAX_BUDGET_INR} step={1} placeholder="No cap" value={draft ?? (budget === null ? '' : budget)}
                aria-describedby={budgetHelp} aria-invalid={draft !== null && proposed === null || undefined}
                onChange={(event) => setDraft(event.target.value)} />
            </label>
            <button type="button" className="button primary" disabled={!changed}
              onClick={() => { if (changed) onTestBudget?.(proposed, inspected.plan.id, condition) }}>Test this budget <ArrowRight size={15} /></button>
          </div>
          {changed && <p className="frontier-budget-finding">{previewGap > 0 ?
            `${rupees.format(previewGap)} above the preview cap for this plan.` : 'This plan’s cost fits the preview cap.'}
            {proposed > costMaximum && ' The preview cap is above the chart’s scale.'}</p>}
          <p className="subtle" id={budgetHelp}>{draft !== null && proposed === null ?
            'Enter a whole-rupee budget between ₹0 and ' + rupees.format(MAX_BUDGET_INR) + '.' :
            'Preview changes the cost limit. A retest checks all limits and determines qualification.'}</p>
          <div className="frontier-budget-actions">
            {inspected.status === 'excluded' && inspected.plan.modeled_cost_inr !== budget &&
              inspected.plan.modeled_cost_inr <= MAX_BUDGET_INR && <button type="button" className="text-button"
                disabled={proposed === inspected.plan.modeled_cost_inr}
                onClick={() => setDraft(String(inspected.plan.modeled_cost_inr))}>
                Preview plan cost · {rupees.format(inspected.plan.modeled_cost_inr)}
              </button>}
            {draft !== null && <button type="button" className="text-button"
              onClick={() => setDraft(null)}>Reset preview</button>}
          </div>
        </div>}
        {(edge.length > 0 || result.run_meta.feasible_untested > 0) && <details className="comparison-details frontier-tradeoff">
          <summary>How to read the trade-offs</summary>
          {edge.length > 0 && <p>Outlined plans form the frontier. No tested alternative improves their cost or outcome without giving up ground on the other measure. Qualification follows the operational checks.</p>}
          {result.run_meta.feasible_untested > 0 && <p>{number.format(result.run_meta.feasible_untested)} feasible plans were outside this run’s search.</p>}
        </details>}
      </div>
      <Selection entry={inspected} reference={reference} result={result} condition={condition} onCondition={setCondition} onEvidence={onEvidence} />
    </div>
  </section>
}
