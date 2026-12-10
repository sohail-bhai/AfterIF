import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, ArrowUp, ArrowUpRight, ChartNoAxesCombined, Check, GitFork, MessageSquare, ReceiptText, RotateCcw } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import type { Answer, Context, Exchange, ToolStep } from '../types'

type Props = {
  exchanges: Exchange[]
  suggestions: string[]
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  onAsk: (question: string) => Promise<boolean>
  onReset: () => void
  onPlanning: (answer: Answer) => void
  onEvidence: (ids: string[]) => void
  loading: boolean
  error: string
  providerMode: 'demo' | 'configured'
  offline: boolean
  progress: ToolStep[]
  pendingQuestion: string
}

const PREPARED_GOAL = 'Can we reach a median first wait of 25 days in 8 weeks with a budget of ₹2 lakh and no permanent hiring?'

const TOOL_LABELS: Record<string, string> = {
  interpret_question: 'Validated the question and scope',
  provider_tool_selection: 'Received a structured tool request',
  investigate_access: 'Checked referrals, delays and capacity',
  compare_periods: 'Compared reporting windows',
  forecast_demand: 'Evaluated the demand outlook',
  compose_investigation: 'Assembled the answer from evidence',
  refine_context: 'Updated the reporting scope or plan constraints',
  inspect_comparison: 'Read the selected simulation results',
  preview_interventions: 'Calculated the intervention preview',
}

function stepLabel(step: ToolStep) {
  return TOOL_LABELS[step.tool] ?? 'Measured ' + step.tool.replace(/^measure_/, '').replaceAll('_', ' ')
}

export function ContextSummary({ context }: { context: Context }) {
  const { scope, constraints, target } = context
  return <div className="context-summary" aria-label="Conversation context">
    <span>{printDate(scope.period.start)}–{printDate(scope.period.end)}</span>
    {scope.department_ids.length > 0 && <span>{scope.department_ids.join(', ')}</span>}
    {scope.excluded_department_ids.length > 0 && <span>Excludes {scope.excluded_department_ids.join(', ')}</span>}
    {constraints.budget_inr !== null && <span>Budget {rupees.format(constraints.budget_inr)}</span>}
    {constraints.hiring_policy === 'no_permanent' && <span>No permanent hiring</span>}
    {constraints.hiring_policy === 'none' && <span>No hiring, including temporary</span>}
    {constraints.max_temporary_staff != null && <span>Up to {constraints.max_temporary_staff} temporary staff</span>}
    {target && <span>{number.format(target.value)} {target.metric === 'backlog_end' ? 'referrals' :
      target.metric === 'overdue_rate' ? '%' : 'days'} · {target.horizon_weeks} weeks</span>}
  </div>
}

export function AnalystPanel({ exchanges, suggestions, inputRef, onAsk, onReset, onPlanning, onEvidence,
  loading, error, providerMode, offline, progress, pendingQuestion }: Props) {
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)
  const thread = useRef<HTMLDivElement>(null)
  const latest = exchanges.at(-1)?.answer
  const mode = offline ? 'demo' : latest?.provider_mode ?? providerMode
  useEffect(() => {
    const container = thread.current
    const recent = container?.lastElementChild
    if (container && recent) {
      container.scrollTop += recent.getBoundingClientRect().top - container.getBoundingClientRect().top - 12
    }
  }, [exchanges, loading, progress.length])

  async function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || loading) return
    setDraft('')
    if (!await onAsk(question)) setDraft((current) => current || question)
  }

  return (
    <section className="card analyst" aria-labelledby="analyst-title">
      <header className="analyst-header">
        <div className="analyst-logo"><MessageSquare size={19} /></div>
        <div>
          <h2 id="analyst-title">Ask AFTERIF</h2>
          <p>{mode === 'provider' ? 'Tool-enabled analyst' : mode === 'configured' ? 'Tool-enabled provider ready' :
            mode === 'fallback' ? 'Provider unavailable · demo fallback' : 'Demo mode · limited supported intents'}</p>
        </div>
        {exchanges.length > 0 && <button className="icon-button" title="New conversation"
          aria-label="New conversation" onClick={onReset} disabled={loading}><RotateCcw size={16} /></button>}
      </header>
      {latest && <ContextSummary context={latest.context} />}
      <div className="analyst-thread" ref={thread} role="log" aria-label="Conversation" aria-live="polite">
        {exchanges.length === 0 && <div className="analyst-start">
          <h3>What would you like to investigate?</h3>
          <div className="suggestions">{suggestions.slice(0, 3).map((question) => (
            <button key={question} className="suggestion" type="button" disabled={loading} onClick={() => void onAsk(question)}>
              <span>{question}</span><ArrowUpRight size={15} />
            </button>
          ))}</div>
        </div>}
        {exchanges.map(({ question, answer }) => (
          <article className="exchange" key={answer.message_id}>
            <div className="question">{question}</div>
            <div className="answer">
              {answer === latest && answer.tool_trace.length > 0 && !loading && <ul className="completed-checks" aria-label="Completed investigation steps">
                {answer.tool_trace.slice(0, 3).map((step, index) => <li key={index} style={{ animationDelay: (index * 85) + 'ms' }}>
                  <Check size={14} />{stepLabel(step)}
                </li>)}
              </ul>}
              <p>{answer.summary}{!!answer.summary_evidence_ids?.length && <button className="inline-proof"
                aria-label="Open evidence for the answer" onClick={() => onEvidence(answer.summary_evidence_ids ?? [])}>
                <ReceiptText size={14} /></button>}</p>
              {answer.findings.length > 0 && <ul className="findings">{answer.findings.slice(0, expanded === answer.message_id ? undefined : 3).map((item, index) => (
                <li key={index}>{item.type !== 'observed' && <small className="finding-kind">
                  {item.type === 'projected' ? 'Modeled' : 'Possible contributor'}
                </small>}<span>{item.text}</span>{item.evidence_ids.length > 0 &&
                  <button className="inline-proof" aria-label={'Open evidence for finding ' + (index + 1)}
                    onClick={() => onEvidence(item.evidence_ids)}><ReceiptText size={14} /></button>}</li>
              ))}</ul>}
              {answer.findings.length > 3 && <button className="text-button show-findings" type="button"
                aria-expanded={expanded === answer.message_id} onClick={() => setExpanded(expanded === answer.message_id ? null : answer.message_id)}>
                {expanded === answer.message_id ? 'Show fewer findings' : 'Show all findings'}
              </button>}
              {!!answer.next_steps?.length && <details className="small-details"><summary>Operational next steps</summary>
                <ul>{answer.next_steps.map((item, index) => <li key={index}>{item.text}{item.evidence_ids.length > 0 &&
                  <button className="inline-proof" aria-label={'Open evidence for next step ' + (index + 1)}
                    onClick={() => onEvidence(item.evidence_ids)}><ReceiptText size={14} /></button>}</li>)}</ul>
              </details>}
              {answer.limitations.length > 0 && <details className="small-details">
                <summary>Limitations</summary><ul>{answer.limitations.map((line) => <li key={line}>{line}</li>)}</ul>
              </details>}
              {answer.tool_trace.length > 0 && <details className="small-details"><summary>Completed data checks</summary>
                <ul>{answer.tool_trace.map((step, index) => <li key={index}>{stepLabel(step)} · {step.elapsed_ms} ms</li>)}</ul>
              </details>}
              {answer.simulation_offer && <button className="button primary plan-link" onClick={() => onPlanning(answer)}>
                <GitFork size={16} /> Compare interventions <ArrowRight size={16} />
              </button>}
              {answer === latest && answer.intent === 'investigate' && !answer.context.target && !answer.simulation_offer && !loading &&
                <button className="button secondary plan-link" onClick={() => void onAsk(PREPARED_GOAL)}>
                  <ChartNoAxesCombined size={16} /> Try a 25-day goal <ArrowRight size={16} />
                </button>}
            </div>
          </article>
        ))}
        {loading && <div className="pending-investigation">
          {pendingQuestion && <div className="question">{pendingQuestion}</div>}
          <p className="pending" role="status"><span className="spinner" /> Checking the workspace…</p>
          {progress.length > 0 && <ul className="live-steps" aria-label="Completed checks this turn">{progress.map((step, index) => (
            <li key={index}><Check size={13} /><span>{stepLabel(step)}</span><small>{step.elapsed_ms} ms</small></li>
          ))}</ul>}
        </div>}
      </div>
      <form className="composer" onSubmit={(event) => void submit(event)}>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {latest && !loading && <div className="followups" aria-label="Suggested follow-up questions">
          {latest.suggested_followups.slice(0, 2).map((question) => <button type="button" key={question}
            className="text-button" onClick={() => void onAsk(question)}>{question}<ArrowUpRight size={13} /></button>)}
        </div>}
        <div className="composer-box">
          <label className="sr-only" htmlFor="analyst-question">Ask an operations question</label>
          <textarea id="analyst-question" ref={inputRef} rows={2} maxLength={600} placeholder="Ask about waits, referrals, or capacity…"
            value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) void submit(event)
            }} />
          <button className="send-button" type="submit" aria-label="Send question" disabled={loading || !draft.trim()}>
            <ArrowUp size={17} />
          </button>
        </div>
      </form>
    </section>
  )
}
