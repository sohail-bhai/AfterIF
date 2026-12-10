import { useLayoutEffect, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUp, ArrowUpRight, ChartNoAxesCombined, GitFork, RotateCcw } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import type { Answer, Chart, Context, Department, Evidence, Exchange, ToolStep } from '../types'
import { ChartCard } from './Charts'
import { InvestigationMap } from './InvestigationMap'
import { CampusPreview } from './campus/CampusPreview'

type Props = {
  selected?: Exchange
  latestId?: string
  suggestions: string[]
  departments: Department[]
  scopeControls: ReactNode
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  draft: string
  setDraft: Dispatch<SetStateAction<string>>
  onAsk: (question: string) => Promise<boolean>
  onReset: () => void
  onPlanning: (answer: Answer) => void
  onLab: () => void
  onEvidence: (ids: string[]) => void
  loading: boolean
  scopeChanged: boolean
  error: string
  providerMode: 'demo' | 'configured'
  offline: boolean
  progress: ToolStep[]
  pendingQuestion: string
}

const PREPARED_GOAL = 'Can we reach a median first wait of 20 days in 8 weeks with a budget of ₹2 lakh and no permanent hiring?'
const CHART_BREAKDOWNS: Readonly<Record<string, readonly string[] | undefined>> = {
  weekly_activity: ['referrals', 'throughput'],
  department_wait: ['first_wait'],
}

function sameScope(left: Evidence, right: Evidence) {
  const a = left.scope
  const b = right.scope
  return left.data_kind === right.data_kind && left.dataset_version === right.dataset_version &&
    a.period.start === b.period.start && a.period.end === b.period.end &&
    a.department_ids.length === b.department_ids.length && a.department_ids.every((id) => b.department_ids.includes(id)) &&
    a.excluded_department_ids.length === b.excluded_department_ids.length &&
    a.excluded_department_ids.every((id) => b.excluded_department_ids.includes(id))
}

function chartRelationship(chart: Chart, ids: string[], evidence: Map<string, Evidence>) {
  if (chart.evidence_ids.some((id) => ids.includes(id))) return 'direct'
  const breakdown = chart.evidence_ids.some((id) => {
    const chartReceipt = evidence.get(id)
    if (!chartReceipt) return false
    return ids.some((findingId) => {
      const receipt = evidence.get(findingId)
      return receipt && CHART_BREAKDOWNS[chartReceipt.metric_id]?.includes(receipt.metric_id) && sameScope(chartReceipt, receipt)
    })
  })
  return breakdown ? 'breakdown' : null
}

function focusContent(element: HTMLElement | null) {
  if (!element) return
  element.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  element.focus({ preventScroll: true })
}

export function ContextSummary({ context }: { context: Context }) {
  const { scope, constraints, target } = context
  return <div className="context-summary" aria-label="Conversation context">
    <span>{printDate(scope.period.start)}–{printDate(scope.period.end)}</span>
    {scope.department_ids.length > 0 && <span>{scope.department_ids.join(', ')}</span>}
    {scope.excluded_department_ids.length > 0 && <span>Excludes {scope.excluded_department_ids.join(', ')}</span>}
    {constraints.budget_inr !== null && <span>Budget {rupees.format(constraints.budget_inr)}</span>}
    {constraints.hiring_policy === 'no_permanent' && <span>No permanent hiring</span>}
    {constraints.hiring_policy === 'none' && <span>No additional staffing</span>}
    {constraints.max_temporary_staff != null && <span>Up to {constraints.max_temporary_staff} temporary staff</span>}
    {target && <span>{number.format(target.value)} {target.metric === 'backlog_end' ? 'referrals' :
      target.metric === 'overdue_rate' ? '%' : 'days'} · {target.horizon_weeks} weeks</span>}
  </div>
}

export function AnalystPanel({ selected, latestId, suggestions, departments, scopeControls, inputRef, draft, setDraft,
  onAsk, onReset, onPlanning, onLab, onEvidence, loading, scopeChanged, error, providerMode, offline, progress, pendingQuestion }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [related, setRelated] = useState<string[]>([])
  const form = useRef<HTMLFormElement>(null)
  const origin = useRef<number | null>(null)
  const moving = useRef<Animation | null>(null)
  const answer = selected?.answer
  const evidence = new Map(answer?.evidence.map((receipt) => [receipt.id, receipt]))
  const question = pendingQuestion || selected?.question
  const steps = pendingQuestion ? progress : answer?.tool_trace ?? []
  const active = !!question
  const mode = offline ? 'demo' : answer?.provider_mode ?? providerMode
  const modeLabel = mode === 'provider' ? 'Tool-enabled analyst' : mode === 'configured' ? 'Provider ready' :
    mode === 'fallback' ? 'Offline fallback' : 'Offline analyst'

  useLayoutEffect(() => {
    if (!active || origin.current === null || !form.current) return
    const composer = form.current
    const distance = origin.current - composer.getBoundingClientRect().top
    origin.current = null
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(distance) < 6) return
    moving.current?.cancel()
    moving.current = composer.animate([{ transform: 'translateY(' + distance + 'px)' }, { transform: 'translateY(0)' }],
      { duration: 310, easing: 'cubic-bezier(.22,.75,.25,1)' })
    return () => moving.current?.cancel()
  }, [active])

  function ask(questionToAsk: string) {
    if (!active) origin.current = form.current?.getBoundingClientRect().top ?? null
    setRelated([])
    return onAsk(questionToAsk)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = draft.trim()
    if (!value || loading) return
    setDraft('')
    if (!await ask(value)) setDraft((current) => current || value)
  }

  return <section className={'investigation' + (active ? ' is-active' : '')} aria-labelledby="analyst-title">
    <header className="investigation-header">
      <div className="analyst-identity">
        <span className="analyst-symbol" aria-hidden="true"><GitFork size={17} strokeWidth={2.15} /></span>
        <b>AFTERIF</b><span className="analyst-mode"><i />{modeLabel}</span>
        {answer && <div className="investigation-actions">
          <button className="text-button" type="button" onClick={() => focusContent(inputRef.current)}>Ask a follow-up <ArrowDownRight size={15} /></button>
          <button className="text-button new-investigation" title="New conversation"
            aria-label="New conversation" onClick={onReset} disabled={loading}><RotateCcw size={15} /><span>New investigation</span></button>
        </div>}
      </div>
      <h1 id="analyst-title">{question || 'What should change?'}</h1>
      {answer && !pendingQuestion ? <ContextSummary context={answer.context} /> : !active &&
        <p className="welcome-copy">Investigate first-appointment access, then explore how a decision could change it.</p>}
    </header>

    {(pendingQuestion || steps.length > 0) && <InvestigationMap key={question} steps={steps} pending={!!pendingQuestion} />}
    {!pendingQuestion && answer && <article className="investigation-answer" key={answer.message_id}>
      <p className="answer-conclusion">{answer.summary}{!!answer.summary_evidence_ids?.length && <button
        className="inline-proof" aria-label="Open evidence for the answer"
        onClick={() => onEvidence(answer.summary_evidence_ids ?? [])}>Proof <ArrowUpRight size={13} /></button>}</p>
      {answer.findings.length > 0 && <ol className="findings">
        {answer.findings.slice(0, expanded === answer.message_id ? undefined : 3).map((item, index) => {
          const relationships = answer.charts.map((chart) => chartRelationship(chart, item.evidence_ids, evidence))
          const direct = relationships.indexOf('direct')
          const chartIndex = direct >= 0 ? direct : relationships.indexOf('breakdown')
          return <li key={index} onPointerEnter={() => setRelated(item.evidence_ids)} onPointerLeave={() => setRelated([])}
            onFocus={() => setRelated(item.evidence_ids)} onBlur={() => setRelated([])}>
            <div>{item.type !== 'observed' && <span className="finding-kind">
              {item.type === 'projected' ? 'Modeled' : 'Possible contributor'}</span>}{item.text}</div>
            <div className="finding-actions">
              {chartIndex >= 0 && <button type="button" className="text-button finding-chart"
                aria-label={'View chart for finding ' + (index + 1)} title={answer.charts[chartIndex].title}
                onClick={() => focusContent(document.getElementById('investigation-chart-' + chartIndex))}>
                <ChartNoAxesCombined size={15} /> <span>Chart</span>
              </button>}
              {item.evidence_ids.length > 0 && <button className="finding-proof" aria-label={'Open evidence for finding ' + (index + 1)}
                title={'Open evidence for finding ' + (index + 1)} onClick={() => onEvidence(item.evidence_ids)}>
                <span>{index + 1}</span><ArrowUpRight size={13} />
              </button>}
            </div>
          </li>
        })}
      </ol>}
      {answer.findings.length > 3 && <button className="text-button show-findings" type="button"
        aria-expanded={expanded === answer.message_id} onClick={() => setExpanded(expanded === answer.message_id ? null : answer.message_id)}>
        {expanded === answer.message_id ? 'Show fewer findings' : 'Show all findings'}
      </button>}

      {answer.simulation_offer && <button className="button primary plan-link" disabled={loading} onClick={() => onPlanning(answer)}>
        <GitFork size={17} /> Compare interventions <ArrowRight size={16} />
      </button>}
      {answer.message_id === latestId && answer.intent === 'investigate' && !answer.context.target && !answer.simulation_offer &&
        <button className="button secondary plan-link" disabled={loading} onClick={() => void ask(PREPARED_GOAL)}>
          <ChartNoAxesCombined size={17} /> Try a 20-day goal <ArrowRight size={16} />
        </button>}

      {answer.charts.length > 0 && <div className="investigation-charts" aria-label="Charts for this investigation">
        {answer.charts.map((chart, index) => <div key={chart.id} id={'investigation-chart-' + index}
          className="investigation-chart" tabIndex={-1}>
          <ChartCard chart={chart} openEvidence={onEvidence} highlighted={!!chartRelationship(chart, related, evidence)} />
        </div>)}
      </div>}
      <div className="investigation-details">
        {!!answer.next_steps?.length && <details className="small-details"><summary>Operational next steps</summary>
          <ul>{answer.next_steps.map((item, index) => <li key={index}>{item.text}{item.evidence_ids.length > 0 &&
            <button className="inline-proof" aria-label={'Open evidence for next step ' + (index + 1)}
              onClick={() => onEvidence(item.evidence_ids)}><ArrowUpRight size={14} />Proof</button>}</li>)}</ul>
        </details>}
        {answer.limitations.length > 0 && <details className="small-details">
          <summary>Limitations</summary><ul>{answer.limitations.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>}
      </div>
    </article>}

    {answer && !pendingQuestion && <div className="followups" aria-label="Suggested follow-up questions">
        {answer.suggested_followups.slice(0, 2).map((suggestion) => <button type="button" key={suggestion} disabled={loading}
          className="text-button" onClick={() => void ask(suggestion)}>{suggestion}<ArrowUpRight size={14} /></button>)}
    </div>}
    <form className="composer" ref={form} onSubmit={(event) => void submit(event)}>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <div className="composer-box">
        <label className="sr-only" htmlFor="analyst-question">Ask an operations question</label>
        <textarea id="analyst-question" ref={inputRef} rows={1} maxLength={600}
          readOnly={loading} placeholder={active ? 'Ask a follow-up…' : 'Ask about waits, referrals, or capacity…'}
          value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) void submit(event)
          }} />
        <div className="composer-toolbar">
          <div className="composer-scope" role="group" aria-label="Reporting scope">{scopeControls}</div>
          <div className="composer-submit"><kbd title="Enter to submit. Shift+Enter starts a new line.">↵</kbd>
            <button className="send-button" type="submit" aria-label="Send question" disabled={loading || !draft.trim()}>
              {pendingQuestion ? <span className="spinner" /> : <ArrowUp size={17} />}<span>Ask</span>
            </button></div>
        </div>
      </div>
      {scopeChanged && <p className="scope-update"><ArrowDownRight size={14} /> {loading ?
        'Updating the reporting scope…' : 'The next question uses the selected reporting scope.'}</p>}
    </form>

    {!active && <div className="starter-questions">
      <h2>Suggested investigations</h2>
      <div className="suggestions">{suggestions.slice(0, 3).map((suggestion, index) => {
        const Icon = [ChartNoAxesCombined, GitFork, ArrowDownRight][index]
        return <button key={suggestion} className="suggestion" type="button" disabled={loading}
          onClick={() => void ask(suggestion)}><Icon size={18} /><span>{suggestion}</span><ArrowUpRight size={15} /></button>
      })}</div>
    </div>}
    {!active && <CampusPreview departments={departments} onOpen={onLab} />}
  </section>
}
