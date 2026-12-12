import { useId, useRef, type CSSProperties, type RefObject } from 'react'
import { ArrowDownRight, ArrowRight, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react'
import { number } from '../../api'
import { colors } from '../../theme'
import type { ReviewView } from '../labModel'
import { planChanges, type CampusRun, type InspectionFrame, type InspectionSelection } from './model'

const trajectories = [
  { color: colors['slate-light'], dash: '6 4' },
  { color: colors['lab-accent'], dash: undefined },
  { color: colors['series-secondary-light'], dash: '2 3' },
]
const weekLabel = (week: number) => week === 0 ? 'Opening' : 'Week ' + week

type SelectionProps = {
  frame: InspectionFrame
  onChange: (change: Partial<InspectionSelection>) => void
}

export function InspectionControls({ run, frame, onChange, onCompare }: SelectionProps & { run: CampusRun; onCompare: () => void }) {
  const scenarioNote = useId()
  const group = useId()
  return <div className="inspection-controls" role="group" aria-label="Campus inspection controls">
    <fieldset className="inspection-scenarios" aria-describedby={scenarioNote}>
      <legend>Scenario</legend>
      <div>
        {run.result.baseline.scenarios.map(({ name, label }) => <label key={name}>
          <input className="sr-only" type="radio" name={group} checked={frame.scenario === name}
            onChange={() => onChange({ scenario: name })} />
          <span>{label}</span>
        </label>)}
      </div>
    </fieldset>
    <p id={scenarioNote}>Each scenario is a separate modeled future from the shared opening queue.</p>
    <div className="inspection-view-actions">
      {frame.focus !== null && <button className="lab-button" type="button"
        onClick={onCompare}>Compare campuses</button>}
      <details className="inspection-options" onKeyDown={(event) => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return
        event.preventDefault()
        event.stopPropagation()
        event.currentTarget.open = false
        event.currentTarget.querySelector('summary')?.focus()
      }}>
        <summary className="lab-button"><SlidersHorizontal size={15} aria-hidden="true" /> Comparison options</summary>
        <div className="inspection-option-panel">
          <label>Campus view<select value={frame.focus ?? ''} onChange={(event) =>
            onChange({ focus: event.target.value === '' ? null : Number(event.target.value) })}>
            <option value="">Compare campuses</option>
            {frame.worlds.map(({ plan }, index) => <option value={index} key={plan.plan.id}>{plan.plan.label}</option>)}
          </select></label>
          {run.alternatives.length > 0 && <label>Alternative plan<select value={frame.alternative}
            onChange={(event) => onChange({ alternative: event.target.value })}>
            {run.alternatives.map(({ plan }) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
          </select></label>}
        </div>
      </details>
    </div>
  </div>
}

type EmphasisProps = { emphasized: string | null; onEmphasis: (id: string | null) => void }

function QueueChart({ frame, emphasized }: { frame: InspectionFrame; emphasized: string | null }) {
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
      const { color, dash } = trajectories[index]
      return <g key={plan.plan.id} color={color} data-emphasized={emphasized === plan.plan.id || undefined}>
        <path className="inspection-line" d={path} strokeDasharray={dash} />
        {pending !== null && <circle className="inspection-point" data-pending={pending} data-plan={plan.plan.id}
          cx={x(frame.week)} cy={y(pending)} r="4.5" />}
      </g>
    })}
  </svg>
}

export function InspectionWorldLabels({ frame, emphasized, onEmphasis, onInspect }: EmphasisProps & {
  frame: InspectionFrame; onInspect: (index: number) => void
}) {
  return <div className="inspection-world-labels" role="group" aria-label="Inspect a campus">
    {frame.worlds.map(({ plan }, index) => <button type="button" key={plan.plan.id}
      aria-label={'Inspect ' + plan.plan.label} data-emphasized={emphasized === plan.plan.id || undefined}
      onPointerEnter={() => onEmphasis(plan.plan.id)} onPointerLeave={() => onEmphasis(null)}
      onFocus={() => onEmphasis(plan.plan.id)} onBlur={() => onEmphasis(null)} onClick={() => onInspect(index)}>
      <span><i style={{ background: trajectories[index].color }} aria-hidden="true" />{plan.plan.label}</span>
    </button>)}
  </div>
}

export function InspectionTransport({ frame, timeline, onChange }: SelectionProps & { timeline: RefObject<HTMLInputElement | null> }) {
  const { week, horizon } = frame
  return <section className="inspection-transport" aria-label="Simulation timeline">
    <div className="transport-current"><span>Modeled week</span><strong>{weekLabel(week)}</strong><small> / {horizon}</small></div>
    <button className="lab-button" type="button" disabled={week === 0} aria-label="Previous week"
      onClick={() => onChange({ week: week - 1 })}><ChevronLeft size={19} /></button>
    <div className="transport-track" style={{ '--week-progress': (100 * week / horizon) + '%' } as CSSProperties}>
      <input ref={timeline} type="range" min="0" max={horizon} step="1" value={week}
        aria-label="Simulation week" aria-valuetext={weekLabel(week)}
        onChange={(event) => onChange({ week: Number(event.target.value) })} />
      <div className="transport-scale" aria-hidden="true">
        {Array.from({ length: horizon + 1 }, (_, step) => <span key={step} style={{ left: (100 * step / horizon) + '%' }}
          data-current={step === week || undefined} data-major={(step === 0 || step === horizon) || undefined}>
          {step === 0 ? 'Open' : step}
        </span>)}
      </div>
    </div>
    <button className="lab-button" type="button" disabled={week === horizon} aria-label="Next week"
      onClick={() => onChange({ week: week + 1 })}><ChevronRight size={19} /></button>
  </section>
}

type InspectionSummaryProps = EmphasisProps & {
  frame: InspectionFrame
  onReview: (view: ReviewView, planId: string | null, sourceTitle?: HTMLElement | null) => void
}

export function InspectionSummary({ frame, emphasized, onEmphasis, onReview }: InspectionSummaryProps) {
  const title = useRef<HTMLHeadingElement>(null)
  const context = frame.worlds[frame.focus ?? Math.min(1, frame.worlds.length - 1)] ?? frame.worlds[0]
  const baseline = context === frame.worlds[0]
  const changes = planChanges(context.plan.plan)
  const capacity = context.plan.added_weekly_slots
  return <div className="inspection-summary">
    <section className="inspection-timeline" aria-label="Queue timeline">
      <div className="inspection-timeline-heading"><h3>Pending referrals</h3>
        <span>Opening queue <b>{frame.opening === null ? 'Unavailable' : number.format(frame.opening)}</b></span></div>
      <QueueChart frame={frame} emphasized={emphasized} />
      <ul className="inspection-counts" aria-label="Queue by campus">
        {frame.worlds.map(({ plan, pending }, index) => <li key={plan.plan.id} data-inspection-plan={plan.plan.id}
          data-emphasized={emphasized === plan.plan.id || undefined}
          onPointerEnter={() => onEmphasis(plan.plan.id)} onPointerLeave={() => onEmphasis(null)}>
          <svg width="18" height="10" viewBox="0 0 18 10" aria-hidden="true"><path d="M0 5h18"
            stroke={trajectories[index].color} strokeDasharray={trajectories[index].dash} strokeWidth={2} /></svg>
          <span>{plan.plan.label}</span>
          <strong>{pending === null ? 'Unavailable' : number.format(pending)}</strong>
        </li>)}
      </ul>
    </section>
    <section className="inspection-detail" aria-label="Campus details" data-emphasized={emphasized === context.plan.plan.id || undefined}
      onPointerEnter={() => onEmphasis(context.plan.plan.id)} onPointerLeave={() => onEmphasis(null)}>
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
          Check longer waits <ArrowDownRight size={15} /></button>
        <button className="lab-button filled" type="button" onClick={() => onReview('brief', context.plan.plan.id, title.current)}>
          Review decision brief <ArrowRight size={15} /></button>
      </div>}
    </section>
  </div>
}
