import { useId, useRef, type RefObject } from 'react'
import { ArrowDownRight, ArrowRight } from 'lucide-react'
import { number } from '../../api'
import type { ScenarioName } from '../../types'
import type { ReviewView } from '../labModel'
import { planChanges, type CampusRun, type InspectionFrame, type InspectionSelection } from './model'

const COLORS = ['#efb585', '#d8f3ab', '#8ed9bf']
const weekLabel = (week: number) => week === 0 ? 'Opening' : 'Week ' + week

type SelectionProps = {
  frame: InspectionFrame
  onChange: (change: Partial<InspectionSelection>) => void
}

export function InspectionControls({ run, frame, onChange }: SelectionProps & { run: CampusRun }) {
  const scenarioNote = useId()
  return <div className="inspection-controls" role="group" aria-label="Campus inspection controls">
    <label>Scenario<select value={frame.scenario} aria-describedby={scenarioNote}
      onChange={(event) => onChange({ scenario: event.target.value as ScenarioName })}>
      {run.result.baseline.scenarios.map(({ name, label }) => <option value={name} key={name}>{label}</option>)}
    </select></label>
    <label>Campus view<select value={frame.focus ?? ''} onChange={(event) =>
      onChange({ focus: event.target.value === '' ? null : Number(event.target.value) })}>
      <option value="">Compare campuses</option>
      {frame.worlds.map(({ plan }, index) => <option value={index} key={plan.plan.id}>{plan.plan.label}</option>)}
    </select></label>
    {run.alternatives.length > 0 && <label className="inspection-alternative">Alternative plan<select value={frame.alternative}
      onChange={(event) => onChange({ alternative: event.target.value })}>
      {run.alternatives.map(({ plan }) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
    </select></label>}
    <p id={scenarioNote}>Each scenario is a separate modeled future from the shared opening queue.</p>
  </div>
}

function QueueChart({ frame }: { frame: InspectionFrame }) {
  const x = (week: number) => 53 + week / frame.horizon * 465
  const y = (pending: number) => 102 - pending / frame.maximum * 88
  const ticks = [...new Set([0, Math.ceil(frame.horizon / 2), frame.horizon])]
  return <svg className="inspection-chart" viewBox="0 0 530 125" role="img"
    aria-label={'Pending referrals at ' + weekLabel(frame.week) + ' on each modeled trajectory'} data-week={frame.week}>
    {[0, frame.maximum / 2, frame.maximum].map((value) => <g key={value}>
      <path d={'M53 ' + y(value) + 'H518'} className="inspection-grid" />
      <text x="47" y={4 + y(value)} textAnchor="end">{number.format(value)}</text>
    </g>)}
    {ticks.map((week) => <text key={week} x={x(week)} y="120" textAnchor={week === 0 ? 'start' : week === frame.horizon ? 'end' : 'middle'}>
      {weekLabel(week)}
    </text>)}
    <path className="inspection-cursor" d={'M' + x(frame.week) + ' 10V103'} />
    {frame.worlds.map(({ plan, points, pending }, index) => {
      const path = points.map(({ week, pending }, i) =>
        (points[i - 1]?.week === week - 1 ? 'L' : 'M') + x(week) + ' ' + y(pending)).join(' ')
      return <g key={plan.plan.id} color={COLORS[index]}>
        <path className="inspection-line" d={path} strokeDasharray={index === 0 ? '5 4' : undefined} />
        {pending !== null && <circle className="inspection-point" data-pending={pending} data-plan={plan.plan.id}
          cx={x(frame.week)} cy={y(pending)} r="4.5" />}
      </g>
    })}
  </svg>
}

export function InspectionWorldLabels({ frame }: { frame: InspectionFrame }) {
  return <ul className="inspection-world-labels" aria-hidden="true">
    {frame.worlds.map(({ plan }, index) => <li key={plan.plan.id}>
      <i style={{ background: COLORS[index] }} />{plan.plan.label}
    </li>)}
  </ul>
}

type InspectionSummaryProps = SelectionProps & {
  timeline: RefObject<HTMLInputElement | null>
  onReview: (view: ReviewView, planId: string | null, sourceTitle?: HTMLElement | null) => void
}

export function InspectionSummary({ frame, timeline, onChange, onReview }: InspectionSummaryProps) {
  const title = useRef<HTMLHeadingElement>(null)
  const context = frame.worlds[frame.focus ?? Math.min(1, frame.worlds.length - 1)] ?? frame.worlds[0]
  const baseline = context === frame.worlds[0]
  const changes = planChanges(context.plan.plan)
  const capacity = context.plan.added_weekly_slots
  return <div className="inspection-summary">
    <section className="inspection-timeline" aria-label="Queue timeline">
      <div className="inspection-timeline-heading"><h3>Pending referrals</h3>
        <span>Opening queue <b>{frame.opening === null ? 'Unavailable' : number.format(frame.opening)}</b></span></div>
      <label className="inspection-scrubber">
        <span>{weekLabel(frame.week)} <small>of {frame.horizon} weeks</small></span>
        <input ref={timeline} type="range" min="0" max={frame.horizon} step="1" value={frame.week}
          aria-label="Simulation week" aria-valuetext={weekLabel(frame.week)}
          onChange={(event) => onChange({ week: Number(event.target.value) })} />
      </label>
      <QueueChart frame={frame} />
      <ul className="inspection-counts" aria-label="Queue by campus">
        {frame.worlds.map(({ plan, pending }, index) => <li key={plan.plan.id} data-inspection-plan={plan.plan.id}>
          <i style={{ background: COLORS[index] }} aria-hidden="true" /><span>{plan.plan.label}</span>
          <strong>{pending === null ? 'Unavailable' : number.format(pending)}</strong>
        </li>)}
      </ul>
    </section>
    <section className="inspection-detail" aria-label="Campus details">
      <span>{baseline ? 'Reference campus' : 'Inspected intervention'}</span>
      <h3 ref={title}>{context.plan.plan.label}</h3>
      <p>{changes.length ? changes.join(' · ') : 'Original service capacity'}</p>
      <dl>
        <div><dt>Pending at {weekLabel(frame.week).toLowerCase()}</dt>
          <dd>{context.pending === null ? 'Unavailable' : number.format(context.pending)}</dd></div>
        {context.sample && <div><dt>Appointment slots over {frame.horizon} weeks</dt>
          <dd>{number.format(context.sample.outcome.available_slots)}</dd></div>}
        {!baseline && capacity != null && <div><dt>Added slots per week on average</dt><dd>{number.format(capacity)}</dd></div>}
      </dl>
      {!baseline && <div className="verdict-actions">
        <button className="lab-button" type="button" onClick={() => onReview('crash', context.plan.plan.id, title.current)}>
          Open CrashTest <ArrowDownRight size={15} /></button>
        <button className="lab-button filled" type="button" onClick={() => onReview('brief', context.plan.plan.id, title.current)}>
          Review decision brief <ArrowRight size={15} /></button>
      </div>}
    </section>
  </div>
}
