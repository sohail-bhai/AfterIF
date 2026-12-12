import { useState } from 'react'
import { ArrowRight, ChevronDown, GitFork, MessageSquareText, ReceiptText, RefreshCw } from 'lucide-react'
import { number, printDate } from '../api'
import type { Briefing, Signal } from '../types'

type Actions = {
  disabled: boolean
  investigate: (signal: Signal) => void
  prevent: (signal: Signal) => void
  proof: (ids: string[]) => void
}

function Trend({ data, proof }: { data: Briefing; proof: Actions['proof'] }) {
  const [flow, setFlow] = useState(false)
  const { history, outlook } = data
  const latest = history[history.length - 1]
  const projection = (flow ? outlook?.demand : outlook?.pending) ?? []
  const first = history.map(w => flow ? w.referrals : w.pending)
  const second = flow ? history.map(w => w.attended) : []
  const max = Math.ceil(Math.max(...first, ...second, ...projection) * 1.12 / 10) * 10
  const x = (i: number) => 16 + i * 520 / (first.length + projection.length - 1)
  const y = (v: number) => 185 - v * 167 / max
  const last = history.length - 1
  const line = (values: number[], start = 0) => values.map((v, i) => x(i + start) + ',' + y(v)).join(' ')
  const metric = flow ? 'Incoming referrals' : 'Pending referrals'
  const receipts = data.evidence.filter(e => e.metric_id === 'signal_history').map(e => e.id)
  return <figure className="sig-chart">
    <div className="sig-line"><div className="sig-tabs">
      <button aria-pressed={!flow} onClick={() => setFlow(false)}>Queue</button>
      <button aria-pressed={flow} onClick={() => setFlow(true)}>Demand vs visits</button>
    </div><button className="text-button" onClick={() => proof([...receipts, ...outlook?.evidence_ids ?? []])}>
      <ReceiptText size={15}/> Proof</button></div>
    <div className="sig-line sig-readout"><span>{metric} <b>{first[last]}</b></span>
      {projection.length > 0 && <span>In four weeks <b>{projection.at(-1)}</b></span>}</div>
    <svg viewBox="0 0 565 214" role="img" aria-label={metric + ' from ' + first[0] + ' to ' + first[last] + ', weekly'}>
      {[0, 1, 2, 3].map(i => <line key={i} x1="16" x2="536" y1={y(max * i / 3)} y2={y(max * i / 3)} stroke="#354154"/>)}
      {projection.length > 0 && <rect x={x(last)} y="12" width={536 - x(last)} height="173" fill="#a8bfff" opacity=".07"/>}
      <polygon points={'16,185 ' + line(first) + ' ' + x(last) + ',185'} fill="#658aff" opacity=".17"/>
      <polyline points={line(first)} fill="none" stroke="#9db7ff" strokeWidth="3.5" strokeLinejoin="round"/>
      {flow && <polyline points={line(second)} stroke="#a2d5bb" strokeWidth="3" fill="none"/>}
      <line x1={x(last)} x2={x(last)} y1="12" y2="185" stroke="#93a2ba" strokeDasharray="3 5"/>
      <polyline points={line([first[last], ...projection], last)} fill="none" stroke="#e9c38a" strokeWidth="3.5" strokeDasharray="7 5"/>
      {[0, 7, last].map(i => <g key={i}>
        <circle cx={x(i)} cy={y(first[i])} r="4.5" fill="#cbd9ff"/>
        <text x={x(i)} y={y(first[i]) - 12} textAnchor={i ? 'middle' : 'start'}>{first[i]}</text>
        <text x={x(i)} y="207" textAnchor={i ? 'middle' : 'start'}>{printDate(history[i].end)}</text>
      </g>)}
      {outlook && <text fill="#e9c38a" x="539" y="207" textAnchor="end">+4 wk</text>}
    </svg>
    <figcaption>Observed weekly{flow && <span> · First visits in green</span>}{outlook && <em> · Forecast dashed</em>}</figcaption>
    {outlook && <div className="sig-outlook">{flow ?
      <>Next week’s forecast is <b>{outlook.demand[0]} referrals</b>. One-week mean absolute error was {outlook.error} across four historical tests.</> :
      <>At recent exit rates, {outlook.crossing ?
        <>the queue could cross <b>{outlook.watch} pending (+20%) by {printDate(outlook.crossing)}</b>.</> :
        <>the queue stays below the +20% watch line for four weeks.</>} This assumes unchanged service.</>}
    </div>}
    <details><summary>Weekly values and forecast assumptions</summary>
      <p>Week ending {printDate(latest.end, true)} closes the observed series. The forecast uses chronological one-week tests. Historical error is a guide, with no calibrated queue interval or observed future outcomes.</p>
      <table><thead><tr><th>Week</th><th>Intake</th><th>Visits</th><th>Pending</th></tr></thead><tbody>
        {history.map(w => <tr key={w.end}><td>{printDate(w.end)}</td><td>{w.referrals}</td><td>{w.attended}</td><td>{w.pending}</td></tr>)}
        {projection.map((_, i) => <tr key={i}><td>+{i + 1} wk</td><td>{outlook?.demand[i]}</td><td>—</td><td>{outlook?.pending[i]}</td></tr>)}
      </tbody></table>
    </details>
  </figure>
}

function Measures({ signal }: { signal: Signal }) {
  return <div className="sig-measures">
    {signal.measures.map(m => {
      const max = Math.max(m.current, m.previous, 1)
      return <div key={m.label}>
        <span>{m.label}</span>
        <div aria-hidden="true"><i style={{width: m.previous / max * 100 + '%'}}/><i style={{width: m.current / max * 100 + '%'}}/></div>
        <span>{number.format(m.previous)}{m.unit} → <b>{number.format(m.current)}{m.unit}</b></span>
      </div>
    })}
  </div>
}

function ActionsRow({ signal, actions, lead = false }: { signal: Signal; actions: Actions; lead?: boolean }) {
  return <div className="sig-actions">
    <button disabled={actions.disabled} className={lead ? 'button primary' : 'button secondary'} onClick={() => actions.prevent(signal)}>
      <GitFork size={17}/> Explore preventive interventions</button>
    <button disabled={actions.disabled} className="text-button" onClick={() => actions.investigate(signal)}>
      <MessageSquareText size={16}/> Investigate this pattern</button>
    <button className="text-button" onClick={() => actions.proof(signal.evidence_ids)}><ReceiptText size={16}/> Evidence</button>
  </div>
}

function Detail({ signal, actions }: { signal: Signal; actions: Actions }) {
  return <details className="sig-detail">
    <summary><span>{signal.scope_label}</span><strong>{signal.title}</strong>
      <span>{signal.measures[0].previous}{signal.measures[0].unit} → {signal.measures[0].current}{signal.measures[0].unit}</span>
      <ChevronDown size={18}/></summary>
    <div className="sig-detail-body">
      <div><p>{signal.summary} {signal.consequence}</p><b>{signal.action}</b><p>{signal.limitation}</p></div>
      <div><Measures signal={signal}/><p>{signal.rule}</p></div>
    </div>
    <ActionsRow signal={signal} actions={actions}/>
  </details>
}

export function SignalsWorkspace({ data, actions, refresh, workspace }: {
  data: Briefing; actions: Actions; refresh: () => void; workspace: () => void
}) {
  const [lead, ...others] = data.signals
  return <section className="signals" aria-label="Signals briefing">
    <header className="sig-line"><h1>Signals</h1>
      <div className="sig-actions"><span>Synthetic history · {printDate(data.as_of, true)}</span>
        <button className="text-button" onClick={refresh}><RefreshCw size={15}/> Refresh</button>
        <button className="button secondary" onClick={workspace}>Ask the analyst <ArrowRight size={15}/></button>
      </div>
    </header>
    <div className="sig-facts"><b>Track 05 · Scenario facts</b><span>40% rise in mental-health referrals</span>
      <span>Support fragmented across 12 departments</span><span>Typical first wait of three weeks</span></div>
    {data.note && <p role="status">{data.note}</p>}
    {data.period && data.previous && <p className="sig-period">Comparing {printDate(data.period.start)}–{printDate(data.period.end)}
      {' '}with {printDate(data.previous.start)}–{printDate(data.previous.end)} · Eight weeks each</p>}
    <div className="sig-lead">
      {lead ? <article><span className="sig-kicker">{lead.scope_label} · Priority finding</span>
        <h2>{lead.title}</h2><p>{lead.summary}</p>
        <strong>{lead.action}</strong><ActionsRow signal={lead} actions={actions} lead/>
        <details><summary>What changed and why it matters</summary>
          <p>{lead.consequence} {lead.limitation}</p><Measures signal={lead}/><p>{lead.rule}</p>
        </details>
      </article> : <h2>{data.note ? 'Review coverage' : 'No patterns met the alert thresholds'}</h2>}
      {!!data.history.length && <Trend data={data} proof={actions.proof}/>}
    </div>
    {!!others.length && <section className="sig-more"><h2>Where to act</h2>
      {others.slice(0, 4).map(s => <Detail signal={s} key={s.id} actions={actions}/>)}</section>}
    {(!!data.related.length || others.length > 4) && <details className="sig-linked"><summary>Supporting patterns and additional findings</summary>
      {[...data.related, ...others.slice(4)].map(s => <Detail signal={s} key={s.id} actions={actions}/>)}</details>}
    <details className="sig-linked"><summary>How Signals prioritizes findings</summary>
      <p>Overlapping queue, demand and wait findings appear together. Sustained pressure across the pool comes first,
        then deteriorating waits, demand, process delays, interruptions, source gaps and slot reuse opportunities.
        Open a finding for its rule and calculations. All departmental comparisons use at least ten completed pathways per period.</p></details>
  </section>
}
