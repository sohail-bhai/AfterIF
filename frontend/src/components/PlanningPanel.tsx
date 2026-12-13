import type { ReactNode, RefObject } from 'react'
import { Shield } from 'lucide-react'
import { rupees } from '../api'
import { GOAL_PLAIN, SCENARIO_LABEL, STAFF_LEVELS } from './solutions'
import type { GoalMetric, ScenarioName } from '../types'

/** The goal and limits shared by the broad comparison and one selected solution. */
export type PlanningSetup = {
  metric: GoalMetric
  value: string
  weeks: string
  budget: string
  hiring: 'no_permanent' | 'any' | 'none'
}

export function PlanningPanel({ setup, onSetup, disabled, goalRef, staff, basis, scenarios, actions, advanced }: {
  setup: PlanningSetup
  onSetup: (patch: Partial<PlanningSetup>) => void
  disabled: boolean
  goalRef?: RefObject<HTMLLabelElement | null>
  staff?: { value: string; onChange: (value: string) => void }
  basis?: ReactNode
  scenarios?: ScenarioName[]
  actions: ReactNode
  advanced?: ReactNode
}) {
  const plain = GOAL_PLAIN[setup.metric]
  return <div className="planning-panel">
    <div className="solution-fields">
      <label className="solution-field"><span>Measure the goal with</span>
        <select aria-label="Measure the goal with" value={setup.metric} disabled={disabled}
          onChange={(event) => onSetup({ metric: event.target.value as GoalMetric })}>
          <option value="median_first_wait_days">Typical completed first-appointment wait</option>
          <option value="p90_wait_days">Wait for the students who waited longest</option>
          <option value="backlog_end">Requests still waiting at the end</option>
          <option value="overdue_rate">Share of requests waiting over three weeks</option>
        </select></label>
      <label className="solution-field" ref={goalRef}><span>Goal value</span>
        <span className="solution-input"><input aria-label={'Goal value (' + plain.unit + ')'} type="number" min="0"
          max="50000" step="any" required value={setup.value} disabled={disabled}
          onChange={(event) => onSetup({ value: event.target.value })} /><em>{plain.unit}</em></span>
      </label>
      <label className="solution-field"><span>Time to meet the goal</span>
        <span className="solution-input"><input aria-label="Time to meet the goal (weeks)" type="number" min="1" max="12"
          required value={setup.weeks} disabled={disabled}
          onChange={(event) => onSetup({ weeks: event.target.value })} /><em>weeks</em></span>
      </label>
      <label className="solution-field"><span>Planning budget
        {' '}{setup.budget.trim() !== '' ? '· ' + rupees.format(Number(setup.budget)) : '· no cap'}</span>
        <span className="solution-input"><input aria-label="Planning budget (INR)" type="number" min="0" max="10000000"
          placeholder="No cap" value={setup.budget} disabled={disabled}
          onChange={(event) => onSetup({ budget: event.target.value })} /><em>INR</em></span>
      </label>
      <label className="solution-field"><span>Staffing rule</span>
        <select aria-label="Staffing rule" value={setup.hiring} disabled={disabled}
          onChange={(event) => onSetup({ hiring: event.target.value as PlanningSetup['hiring'] })}>
          <option value="no_permanent">no permanent hiring</option>
          <option value="none">no additional staff</option>
          <option value="any">staffing changes allowed</option>
        </select></label>
      {staff && <label className="solution-field"><span>Temporary counsellors</span>
        <select aria-label="Temporary counsellors" value={staff.value} disabled={disabled}
          onChange={(event) => staff.onChange(event.target.value)}>
          {STAFF_LEVELS.map((level) => <option key={level} value={String(level)}>
            {level} counsellor{level === 1 ? '' : 's'}</option>)}
        </select></label>}
    </div>
    {basis && <div className="solution-basis">{basis}</div>}
    {scenarios && scenarios.length > 0 && <p className="planning-conditions"><Shield size={14} aria-hidden="true" />
      Tests run under {scenarios.map((name) => SCENARIO_LABEL[name] ?? name).join(' · ')}</p>}
    <div className="solution-actions">{actions}</div>
    {advanced && <details className="plan-settings"><summary>Advanced settings</summary>{advanced}</details>}
  </div>
}
