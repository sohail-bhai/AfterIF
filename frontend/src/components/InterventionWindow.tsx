import { useCallback, useEffect, useRef, useState } from 'react'
import { GitFork, ReceiptText } from 'lucide-react'
import { api, number, printDate, rupees } from '../api'
import type { ComparisonRow, PlanResult, Simulation, WindowResult } from '../types'

const strokes = ['#96b6ff', '#8fd6bd', '#f8ce84', '#ef9e88', '#d2b7ff']

function Branches({ rows, week, weeks }: { rows: ComparisonRow[]; week: number; weeks: number }) {
  const max = Math.max(...rows.flatMap(r => r.pending), 1)
  const x = (i: number) => 25 + 620 * i / weeks
  const y = (n: number) => 173 - n * 146 / max
  return <svg viewBox="0 0 670 202" role="img" aria-label={'Simulated pending referrals through week ' + week}>
    {[0, 1, 2, 3].map(i => <line key={i} x1="25" x2="645" y1={y(i * max/3)} y2={y(i * max/3)} stroke="#39475c"/>)}
    {rows.map((row, index) => <g key={row.label}>
      <polyline points={row.pending.map((n,i) => x(i) + ',' + y(n)).join(' ')} stroke={strokes[index]}
        strokeWidth="3.2" strokeLinejoin="round" fill="none" pathLength="1" strokeDasharray="1" />
      <circle cx={x(week)} cy={y(row.pending[week])} r="5" fill={strokes[index]} stroke="#111722" strokeWidth="2"/>
    </g>)}
    <line x1={x(week)} x2={x(week)} y1="18" y2="174" stroke="white" strokeDasharray="3 5"/>
    <text x="25" y="197">Opening · {rows[0].pending[0]}</text><text x="645" y="197" textAnchor="end">Week {weeks}</text>
  </svg>
}

export function InterventionWindow({ result, choice, autoCompare, onEvidence }: {
  result: Simulation; choice: PlanResult; autoCompare: boolean; onEvidence: (ids: string[]) => void
}) {
  const [data, setData] = useState<WindowResult>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [demand, setDemand] = useState(false)
  const weeks = result.target.horizon_weeks
  const [week, setWeek] = useState(weeks)
  const section = useRef<HTMLElement>(null)

  const started = useRef(false)
  const compare = useCallback(async () => {
    if (started.current) return
    started.current = true
    setLoading(true)
    setError('')
    try {
      setData(await api<WindowResult>('/simulations/results/' + result.id + '/window?plan_id=' + choice.plan.id))
    } catch (reason) {
      started.current = false
      setError((reason as Error).message)
    } finally {
      setLoading(false)
    }
  }, [result.id, choice.plan.id])

  useEffect(() => {
    if (!autoCompare || !section.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect()
        void compare()
      }
    })
    observer.observe(section.current)
    return () => observer.disconnect()
  }, [autoCompare, compare])

  const rows = data && (demand ? data.demand : data.timing)
  const firstFailure = data?.demand.find(r => r.failed.length)
  const delay = data?.timing[1]
  const difference = delay && data ? delay.outcome.pending - data.timing[0].outcome.pending : 0
  return <section ref={section} className="timing" aria-label="What happens if we delay?">
    <header className="sig-line"><div><h2>What happens if we delay?</h2>
      <p>Simulation · {choice.plan.label} · {printDate(result.projected_start)}–{printDate(result.projected_end, true)}</p></div>
      {!data && autoCompare && !error ? <span role="status">Comparing start dates…</span> :
        !data ? <button className="button secondary" disabled={loading} onClick={compare}>
        <GitFork size={16}/>{loading ? 'Comparing start dates…' : 'Compare start dates'}</button> :
        <button className="text-button" onClick={() => onEvidence([data.evidence.id])}><ReceiptText size={16}/> Timing evidence</button>}
    </header>
    {error && <p role="alert">{error}</p>}
    {data && rows && <>
      {data.timing.length > 2 && <div className="delay-summary">
        <h3>{Math.round(Math.abs(difference)) > 0
          ? <>With 20% more referrals, waiting one week could leave about {number.format(Math.round(Math.abs(difference)))} {difference > 0 ? 'more' : 'fewer'} referrals still waiting after {weeks} weeks.</>
          : <>Starting now and waiting one week give similar average queues after {weeks} weeks.</>}</h3>
        <p className="subtle">Modeled referrals still waiting at the end of the horizon under demand +20%. Each row is the same plan with a later start.</p>
        <dl>{data.timing.map((row) => <div key={row.label} data-baseline={row.cost === 0 || undefined}>
          <dt>{row.label}</dt>
          <dd><b>{number.format(Math.round(row.outcome.pending))}</b> still waiting
            <small>{row.cost === 0 ? 'No action' : row.qualified === true ? 'Checks met' :
              row.qualified === false ? 'A check was missed' : 'Timing only'}</small></dd></div>)}</dl>
      </div>}
      <details><summary>Explore the timeline and demand tests</summary>
      <div className="sig-tabs">
        <button aria-pressed={!demand} onClick={() => setDemand(false)}>Timing · Demand +20%</button>
        <button aria-pressed={demand} onClick={() => setDemand(true)}>What if more students need help?</button>
      </div>
      <h3>{demand ? firstFailure ? 'First tested level with a failed or incomplete check · ' + firstFailure.label :
        'All tested levels passed the applicable checks' : 'How the waiting list changes each week'}</h3>
      <div className="timeline-grid">
        <div><Branches key={String(demand)} rows={rows} week={week} weeks={weeks}/>
          <input type="range" aria-label="Inspect queue week" value={week} max={weeks} min={0} step="1"
            onChange={event => setWeek(Number(event.target.value))}/></div>
        <div><b>Pending · Week {week}</b>
          {rows.map((r,i) => <div className="sig-line" key={r.label}>
            <span style={{color: strokes[i]}}>{r.label}</span><b>{number.format(r.pending[week])}</b></div>)}</div>
      </div>
      {demand && <div className="demand-levels">{rows.map(r => <div key={r.label}><strong>{r.label}</strong>
        <span>{r.failed.length ? 'Check missed' : r.qualified ? 'Checks met' : 'Normal conditions'}</span>
        <small>{r.outcome.pending} still waiting</small></div>)}</div>}
      <p>{demand ? 'Each tested increase uses the same plan. The first missed check applies to that tested level.' :
        'Starting now includes setup time. Waiting leaves fewer weeks to help students at the same committed cost.'}</p>
      <details><summary>See all calculated outcomes</summary><div className="table-scroll" tabIndex={0} role="region" aria-label="Timing outcomes">
        <table><thead><tr><th>Scenario</th><th>Median / P90 days</th><th>Pending</th><th>Pending &gt;21d</th>
          <th>Completed</th><th>Target met</th><th>Fully active</th><th>Cost</th><th>Checks</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.label}>
            <th>{r.label}</th><td>{r.outcome.median_wait_days ?? '—'} / {r.outcome.p90_wait_days ?? '—'}</td>
            <td>{r.outcome.pending}</td><td>{r.outcome.pending_over_21}</td><td>{r.outcome.completion_rate}%</td>
            <td>{number.format(100 * r.attainment)}%</td><td>{r.active_weeks} wk</td><td>{rupees.format(r.cost)}</td>
            <td>{r.qualified === true ? 'Qualifies' : r.label === 'No action' ? 'Baseline' :
              r.failed.join(', ') || 'Normal only'}</td></tr>)}</tbody></table>
      </div>
      <p>Simulated averages across {data.samples} paired futures per condition. Waits cover all completed visits.
        Guarded wait targets use the final four weeks or the shorter horizon. Target shares describe samples.</p>
      <p>Qualification checks normal and the selected stress, including an independent recheck.
        {demand ? ' Demand tests reuse seeds. Arrival counts and mix can vary. Each level is tested separately.' :
          ' Starts include implementation lead time. Later starts shorten active service at the same committed cost.'}</p>
      </details>
      </details>
    </>}
  </section>
}
