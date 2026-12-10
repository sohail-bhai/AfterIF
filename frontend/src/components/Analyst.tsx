import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUp, ArrowUpRight, ChartNoAxesCombined, MessageSquare, ReceiptText, RotateCcw } from 'lucide-react'
import { printDate, rupees } from '../api'
import type { Context, Exchange } from '../types'

type Props = {
  exchanges: Exchange[]
  suggestions: string[]
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  onAsk: (question: string) => Promise<void>
  onReset: () => void
  onPlanning: () => void
  onEvidence: (ids: string[]) => void
  loading: boolean
  error: string
  providerMode: 'demo' | 'configured'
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
    {target && <span>{target.horizon_weeks}-week goal</span>}
  </div>
}

export function AnalystPanel({ exchanges, suggestions, inputRef, onAsk, onReset, onPlanning, onEvidence,
  loading, error, providerMode }: Props) {
  const [draft, setDraft] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  const latest = exchanges.at(-1)?.answer
  const mode = latest?.provider_mode ?? providerMode
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [exchanges, loading])

  function submit(event: FormEvent) {
    event.preventDefault()
    const question = draft.trim()
    if (!question || loading) return
    setDraft('')
    void onAsk(question)
  }

  return (
    <section className="card analyst" aria-labelledby="analyst-title">
      <header className="analyst-header">
        <div className="analyst-logo"><MessageSquare size={19} /></div>
        <div>
          <h2 id="analyst-title">Ask AFTERIF</h2>
          <p>{mode === 'provider' ? 'Provider-assisted intent' : mode === 'configured' ? 'Provider configured' :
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
              <p>{answer.summary}</p>
              {answer.findings.length > 0 && <ul className="findings">{answer.findings.map((item, index) => (
                <li key={index}><span>{item.text}</span>{item.evidence_ids.length > 0 &&
                  <button className="inline-proof" aria-label={'Open evidence for finding ' + (index + 1)}
                    onClick={() => onEvidence(item.evidence_ids)}><ReceiptText size={14} /></button>}</li>
              ))}</ul>}
              {answer.limitations.length > 0 && <details className="small-details">
                <summary>Limitations</summary><ul>{answer.limitations.map((line) => <li key={line}>{line}</li>)}</ul>
              </details>}
              {answer.tool_trace.length > 0 && <details className="small-details"><summary>Completed data checks</summary>
                <ul>{answer.tool_trace.map((step) => <li key={step.tool}>{step.tool.replaceAll('_', ' ')} · {step.elapsed_ms} ms</li>)}</ul>
              </details>}
              {answer.simulation_offer && <button className="text-button plan-link" onClick={onPlanning}>
                <ChartNoAxesCombined size={15} /> Compare interventions <ArrowUpRight size={14} />
              </button>}
            </div>
          </article>
        ))}
        {loading && <p className="pending" role="status"><span className="spinner" /> Checking the workspace…</p>}
      </div>
      <form className="composer" onSubmit={submit}>
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="composer-box">
          <label className="sr-only" htmlFor="analyst-question">Ask an operations question</label>
          <textarea id="analyst-question" ref={inputRef} rows={1} maxLength={600} placeholder="Ask about waits, referrals, or capacity…"
            value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
            }} />
          <button className="send-button" type="submit" aria-label="Send question" disabled={loading || !draft.trim()}>
            <ArrowUp size={17} />
          </button>
        </div>
      </form>
    </section>
  )
}
