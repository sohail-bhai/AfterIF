import { useEffect, useRef, useState } from 'react'
import { ArrowRight, MessageSquareText, ReceiptText, RefreshCw } from 'lucide-react'
import { number, printDate } from '../api'
import type { Briefing, Signal } from '../types'

import { solutions, solution, modeled, goalReason, evidence, type Solution } from './solutions'

type Actions = {
  disabled: boolean
  investigate: (signal: Signal) => void
  prevent: (signal: Signal, option: Solution) => void
  compare: (signal: Signal) => void
  proof: (ids: string[]) => void
}

function Trend({ data, proof }: { data: Briefing; proof: Actions['proof'] }) {
  const [flow, setFlow] = useState(false)
  const { history, outlook } = data
  const latest = history[history.length - 1]
  const projection = (flow ? outlook?.demand : outlook?.pending) ?? []
  const first = history.map(w => flow ? w.referrals : w.pending)
  const second = flow ? history.map(w => w.attended) : []
  const max = Math.max(10, Math.ceil(Math.max(...first, ...second, ...projection) * 1.12 / 10) * 10)
  const x = (i: number) => 16 + i * 520 / Math.max(1, first.length + projection.length - 1)
  const y = (v: number) => 185 - v * 167 / max
  const last = history.length - 1
  const line = (values: number[], start = 0) => values.map((v, i) => x(i + start) + ',' + y(v)).join(' ')
  const metric = flow ? 'Incoming referrals' : 'Requests still waiting'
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
      {[...new Set([0, Math.min(7, last), last])].map(i => <g key={i}>
        <circle cx={x(i)} cy={y(first[i])} r="4.5" fill="#cbd9ff"/>
        <text x={x(i)} y={y(first[i]) - 12} textAnchor={i ? 'middle' : 'start'}>{first[i]}</text>
        <text x={x(i)} y="207" textAnchor={i ? 'middle' : 'start'}>{printDate(history[i].end)}</text>
      </g>)}
      {outlook && <text fill="#e9c38a" x="539" y="207" textAnchor="end">+4 wk</text>}
    </svg>
    <figcaption>Observed weekly{flow && <span> · First visits in green</span>}{outlook && <em> · Forecast dashed</em>}</figcaption>
    {outlook && <div className="sig-outlook">{flow ?
      <>Next week’s forecast is <b>{outlook.demand[0]} referrals</b>. Across four earlier tests, next week’s forecast was off by an average of {outlook.error} referrals.</> :
      <>If first visits and withdrawals continue at recent rates, {outlook.crossing ?
        <>the queue could cross <b>{outlook.watch} pending (+20%) by {printDate(outlook.crossing)}</b>.</> :
        <>the queue stays below the +20% watch line for four weeks.</>} This assumes unchanged service.</>}
    </div>}
    <details><summary>Weekly values and forecast assumptions</summary>
      <p>Week ending {printDate(latest.end, true)} closes the observed series. The forecast uses chronological one-week tests. Historical error is a guide, with no calibrated queue interval or observed future outcomes.</p>
      <table><thead><tr><th>Week</th><th>Intake</th><th>Visits</th><th>Still waiting</th></tr></thead><tbody>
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

function Problem({ signal, open }: {signal: Signal; open: () => void}) {
  const measure = signal.measures.find(m => m.label === 'Still waiting') ?? signal.measures[0]
  return <article className="problem-row"><div><small>{signal.scope_label}</small>
    <h3><button onClick={open}>{signal.title}</button></h3><p>{signal.consequence}</p></div>
    <div><strong>{measure.previous}{measure.unit} → {measure.current}{measure.unit}</strong><small>{measure.label}</small></div>
    <div><b>{solution(solutions(signal)[0]).action}</b><button className="text-button" onClick={open}>View solutions <ArrowRight size={15}/></button></div>
  </article>
}

function ProblemDetail({signal,actions,close,factors,pool,initialExploring = false}: {
  signal: Signal; factors: Signal[]; pool: Signal[]; actions: Actions; close: () => void; initialExploring?: boolean
}) {
  const [exploring, setExploring] = useState(!factors.length || initialExploring)
  const [factor, setFactor] = useState(factors[0])
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} className="drawer problem-panel" onClose={close} aria-labelledby="problem-title">
    <button className="button secondary" onClick={() => dialog.current?.close()}>Back to Signals</button>
    <p>{signal.scope_label} · {printDate(signal.context.scope.period.start)}–{printDate(signal.context.scope.period.end)}</p>
    <h2 id="problem-title">{signal.title}</h2>
    {!exploring && factor ? <div className="factor-map">
      <h3>What could be contributing?</h3>
      <p>These patterns appear in the same reporting period. Select one to see what changed.</p>
      <div className="factor-branches">{factors.map(item => {
        const measure = item.id === 'flow' ? item.measures.find(m => m.label === 'Attended first visits') ?? item.measures[0] : item.measures[0]
        return <button key={item.id} aria-pressed={factor.id === item.id} onClick={() => setFactor(item)}>
          {measure.label}<strong>{number.format(measure.current)}{measure.unit}</strong>
        </button>
      })}</div>
      <section aria-live="polite"><h4>{factor.title}</h4><p>{factor.summary}</p><Measures signal={factor}/><p>{factor.limitation}</p></section>
      <button className="text-button" onClick={() => actions.proof(factor.evidence_ids)}>Explain these numbers</button>
      <button disabled={actions.disabled} className="text-button" onClick={() => actions.investigate(factor)}>Ask about this pattern</button>
      <button className="button primary" onClick={() => setExploring(true)}>Explore how we can help <ArrowRight size={16}/></button>
    </div> : <>{!!factors.length && <button className="text-button" onClick={() => setExploring(false)}>Back to contributing factors</button>}
    <h3>What can we do about it?</h3>
    <div className="solution-options">{solutions(signal).map(key => {
      const info = solution(key)
      const measures = evidence(key, signal, pool)
      return <article className="solution-option" key={key}>
        <header><h4>{info.action}</h4>
          <span className="pill">{modeled(key) ? 'Can be tested in the model' : 'Needs human review'}</span></header>
        <p>{info.meaning}</p>
        {!!measures.length && <p className="solution-option-why">Why consider it? The records show
          {' '}{measures.map((measure, index) => <span key={measure.label}>{index > 0 ? ' and ' : ''}
            <b>{measure.text}</b> ({measure.label.toLowerCase()})</span>)}.</p>}
        {!modeled(key) && info.investigation && <p className="subtle">{info.investigation}</p>}
        {modeled(key) ? <button disabled={actions.disabled} className="button secondary"
          onClick={() => actions.prevent(signal, key)}>Explore this solution <ArrowRight size={15}/></button> :
          <button className="text-button" disabled={actions.disabled} onClick={() => actions.investigate(signal)}>
            Ask the analyst about this <ArrowRight size={15}/></button>}
      </article>
    })}</div>
    <div className="solution-compare">
      <button className="button primary" disabled={actions.disabled} onClick={() => actions.compare(signal)}>
        Compare all solutions for me <ArrowRight size={16}/></button>
      <p className="subtle">AFTERIF searches every plan that fits the goal, budget and staffing limits, then shows the best result.</p>
    </div>
    <details><summary>Why these options?</summary><p>{signal.summary}</p><Measures signal={signal}/>
    <p><b>If this continues</b> · {signal.consequence}</p><p>{signal.limitation}</p>
    <div className="sig-actions"><button className="text-button" onClick={() => actions.proof(signal.evidence_ids)}><ReceiptText size={16}/> Evidence</button>
      <button disabled={actions.disabled} className="text-button" onClick={() => actions.investigate(signal)}><MessageSquareText size={16}/> Investigate this pattern</button></div>
    <p>{goalReason(signal.context.target)}</p></details></>}
  </dialog>
}

export function SignalsWorkspace({ data, actions, refresh, workspace, restore, onRestoreHandled }: {
  data: Briefing; actions: Actions; refresh: () => void; workspace: () => void
  restore?: { signal: Signal; solutions: boolean } | null; onRestoreHandled?: () => void
}) {
  const [focus, setFocus] = useState<Signal | null>(null)
  const [focusExploring, setFocusExploring] = useState(false)
  useEffect(() => {
    if (!restore) return
    const all = [...data.signals, ...data.related]
    const match = all.find((item) => item.id === restore.signal.id) ?? restore.signal
    setFocus(match)
    setFocusExploring(restore.solutions)
    onRestoreHandled?.()
  }, [data.related, data.signals, onRestoreHandled, restore])
  const [lead, ...others] = data.signals
  const queue = lead?.measures.find(m => m.label === 'Still waiting')
  const longWait = lead?.measures.find(m => m.label === 'Over 21 days')
  return <section className="signals" aria-label="Signals briefing">
    <header className="sig-line"><div><span className="sig-kicker">Leadership briefing</span><h1>What needs my attention today?</h1><p>See where students are waiting and explore what could help.</p></div>
      <div className="sig-actions"><span>Synthetic history · {printDate(data.as_of, true)}</span>
        <button className="text-button" onClick={refresh}><RefreshCw size={15}/> Refresh</button>
        <button className="button secondary" onClick={workspace}>Ask the analyst <ArrowRight size={15}/></button>
      </div>
    </header>
    {data.note && <p role="status">{data.note}</p>}
    {data.period && data.previous && <p className="sig-period">Comparing {printDate(data.period.start)}–{printDate(data.period.end)}
      {' '}with {printDate(data.previous.start)}–{printDate(data.previous.end)} · Eight weeks each</p>}
    <div className="sig-lead">
      {lead ? <article><span className="sig-kicker">{lead.scope_label} · Priority finding</span>
        <h2>{lead.title}</h2>
        {queue && queue.current > queue.previous ? <p>The waiting list grew from <b>{number.format(queue.previous)}</b> to <b>{number.format(queue.current)}</b> referrals in eight weeks.
          {longWait && <> Of those still waiting, <b>{number.format(longWait.current)}</b> have waited more than three weeks.</>}</p> : <p>{lead.summary}</p>}
        <button className="button primary" onClick={() => { setFocusExploring(false); setFocus(lead) }}>
          {lead.id === 'pressure' ? 'Understand what’s happening' : 'View solutions'} <ArrowRight size={16}/></button>
        <details><summary>What changed and why it matters</summary>
          <p>{lead.consequence} {lead.limitation}</p><Measures signal={lead}/><p>{lead.rule}</p>
        </details>
      </article> : <h2>{data.note ? 'Review coverage' : 'No patterns met the alert thresholds'}</h2>}
      {!!data.history.length && <Trend data={data} proof={actions.proof}/>}
    </div>
    <div className="sig-facts"><b>Track 05 · Scenario facts</b><span>40% rise in mental-health referrals</span>
      <span>Support fragmented across 12 departments</span><span>Typical first wait of three weeks</span></div>
    {!!others.length && <section className="sig-more"><h2>Where to act</h2>
      {others.slice(0, 4).map(s => <Problem signal={s} key={s.id} open={() => { setFocusExploring(false); setFocus(s) }}/>)}</section>}
    {(!!data.related.length || others.length > 4) && <details className="sig-linked"><summary>Supporting patterns and additional findings</summary>
      {[...data.related, ...others.slice(4)].map(s => <Problem signal={s} key={s.id} open={() => { setFocusExploring(false); setFocus(s) }}/>)}</details>}
    {focus && <ProblemDetail key={focus.id + ':' + focusExploring} factors={focus.id === 'pressure' ? [...data.related, ...others].filter(item => ['flow','demand','capacity','intake','source'].includes(item.id)) : []}
      pool={[...data.signals, ...data.related]} signal={focus} initialExploring={focusExploring} actions={actions} close={() => { setFocus(null); setFocusExploring(false) }}/>}
    <details className="sig-linked"><summary>How Signals prioritizes findings</summary>
      <p>Overlapping queue, demand and wait findings appear together. Sustained pressure across the pool comes first,
        then deteriorating waits, demand, process delays, interruptions, source gaps and slot reuse opportunities.
        Open a finding for its rule and calculations. All departmental comparisons use at least ten completed pathways per period.</p></details>
  </section>
}
