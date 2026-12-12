import { useLayoutEffect, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUp, ArrowUpRight, ChartNoAxesCombined, GitFork, RotateCcw } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import type { Answer, Chart, Context, Department, Evidence, Exchange, Scope, ToolStep } from '../types'
import { BrandMark } from './BrandMark'
import { ChartCard } from './Charts'
import { InvestigationMap } from './InvestigationMap'
import { CampusPreview } from './campus/CampusPreview'

type Props = {
  selected?: Exchange
  suggestions: string[]
  departments: Department[]
  findingsOpen?: boolean
  onFindingsToggle: (messageId: string, open: boolean) => void
  scopeControls: ReactNode
  challenge: ReactNode
  inputRef: React.RefObject<HTMLTextAreaElement | null>
  draft: string
  setDraft: Dispatch<SetStateAction<string>>
  onAsk: (question: string) => Promise<boolean>
  onReset: () => void
  onPlanning: (answer: Answer, source: HTMLElement | null) => void
  onLab: (source: HTMLElement | null) => void
  onEvidence: (ids: string[]) => void
  loading: boolean
  scopeChanged: boolean
  error: string
  providerMode: 'demo' | 'configured'
  offline: boolean
  progress: ToolStep[]
  pendingQuestion: string
}

const CHART_BREAKDOWNS: Readonly<Record<string, readonly string[] | undefined>> = {
  weekly_activity: ['referrals', 'throughput'],
  department_wait: ['first_wait'],
  wait_distribution: ['first_wait'],
}

function sameScope(a: Scope, b: Scope) {
  return a.period.start === b.period.start && a.period.end === b.period.end &&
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
      return receipt && CHART_BREAKDOWNS[chartReceipt.metric_id]?.includes(receipt.metric_id) &&
        chartReceipt.data_kind === receipt.data_kind && chartReceipt.dataset_version === receipt.dataset_version &&
        sameScope(chartReceipt.scope, receipt.scope)
    })
  })
  return breakdown ? 'breakdown' : null
}

function matchingChart(charts: Chart[], ids: string[], evidence: Map<string, Evidence>) {
  const relationships = charts.map((chart) => chartRelationship(chart, ids, evidence))
  const direct = relationships.indexOf('direct')
  return direct >= 0 ? direct : relationships.indexOf('breakdown')
}

function numericValue(value: unknown, field?: string) {
  const reading = field && value && typeof value === 'object' ? (value as Record<string, unknown>)[field] : value
  return typeof reading === 'number' && Number.isFinite(reading) ? reading : null
}

function observedFigures(answer: Answer) {
  const cited = new Set([...(answer.summary_evidence_ids ?? []),
    ...answer.findings.filter(({ type }) => type === 'observed').flatMap(({ evidence_ids }) => evidence_ids)])
  const receipts = new Map(answer.evidence.filter((receipt) => cited.has(receipt.id) &&
    receipt.data_kind === 'synthetic_observed' && sameScope(receipt.scope, answer.context.scope))
    .map((receipt) => [receipt.metric_id, receipt]))
  const wait = receipts.get('first_wait')
  const referrals = receipts.get('referrals')
  const attendance = receipts.get('throughput')
  const backlog = receipts.get('backlog')
  const p90 = numericValue(wait?.value, 'p90_days')
  const intake = numericValue(referrals?.value, 'current')
  const completed = numericValue(attendance?.value)
  const older = numericValue(backlog?.value, 'pending_over_21')
  const count = (value: number | null, description: string) => value === null ? undefined : number.format(value) + ' ' + description
  return [
    { label: 'Median first wait', value: numericValue(wait?.value, 'median_days'), unit: 'days',
      note: p90 === null ? 'Half of completed first visits were within this wait' : '9 in 10 completed first visits were within ' + number.format(p90) + ' days', receipts: [wait] },
    { label: intake === null ? 'First appointments attended' : 'New referrals', value: intake ?? completed,
      note: intake === null ? 'During the reporting period' : count(completed, 'first appointments attended'),
      receipts: [referrals, attendance] },
    { label: 'Pending referrals', value: numericValue(backlog?.value, 'end'),
      note: older === null ? 'At the end of the reporting period' : number.format(older) + ' pending over 21 days at period end', receipts: [backlog] },
  ].flatMap(({ value, ...figure }) => value === null ? [] : [{ ...figure, value }])
}

function focusContent(element: HTMLElement | null) {
  if (!element) return
  element.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  element.focus({ preventScroll: true })
}

function ContextSummary({ context, departments }: { context: Context; departments: Department[] }) {
  const { scope, constraints, target } = context
  const names = (ids: string[]) => ids.map((id) => departments.find((department) => department.id === id)?.name ?? id).join(', ')
  return <div className="context-summary" aria-label="Conversation context">
    <span>{printDate(scope.period.start)}–{printDate(scope.period.end)}</span>
    {scope.department_ids.length > 0 && <span>{names(scope.department_ids)}</span>}
    {scope.excluded_department_ids.length > 0 && <span>Excludes {names(scope.excluded_department_ids)}</span>}
    {constraints.budget_inr !== null && <span>Budget {rupees.format(constraints.budget_inr)}</span>}
    {constraints.hiring_policy === 'no_permanent' && <span>No permanent hiring</span>}
    {constraints.hiring_policy === 'none' && <span>No additional staffing</span>}
    {constraints.max_temporary_staff != null && <span>Up to {constraints.max_temporary_staff} temporary staff</span>}
    {target && <span>{number.format(target.value)} {target.metric === 'backlog_end' ? 'referrals' :
      target.metric === 'overdue_rate' ? '%' : 'days'} · {target.horizon_weeks} weeks</span>}
  </div>
}

export function AnalystPanel({ selected, suggestions, departments, findingsOpen, onFindingsToggle, scopeControls, challenge, inputRef, draft, setDraft,
  onAsk, onReset, onPlanning, onLab, onEvidence, loading, scopeChanged, error, providerMode, offline, progress, pendingQuestion }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [related, setRelated] = useState<string[]>([])
  const form = useRef<HTMLFormElement>(null)
  const questionHeading = useRef<HTMLHeadingElement>(null)
  const origin = useRef<number | null>(null)
  const moving = useRef<Animation | null>(null)
  const answer = selected?.answer
  const evidence = new Map(answer?.evidence.map((receipt) => [receipt.id, receipt]))
  const figures = answer ? observedFigures(answer) : []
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
        <span className="analyst-symbol"><BrandMark size={22} /></span>
        <b>AFTERIF</b><span className="analyst-mode"><i />{modeLabel}</span>
        {answer && <div className="investigation-actions">
          <button className="text-button" type="button" onClick={() => focusContent(inputRef.current)}>Ask a follow-up <ArrowDownRight size={15} /></button>
          <button className="text-button new-investigation" title="New conversation"
            aria-label="New conversation" onClick={onReset} disabled={loading}><RotateCcw size={15} /><span>New investigation</span></button>
        </div>}
      </div>
      <h1 id="analyst-title" ref={questionHeading}>{question || 'Improve access to student wellbeing support'}</h1>
      {answer && !pendingQuestion ? <ContextSummary context={answer.context} departments={departments} /> : !active &&
        <p className="welcome-copy">Find out why students wait for a first appointment. Compare staffing and appointment changes before deciding what to try.</p>}
    </header>

    {pendingQuestion && <InvestigationMap key={question} steps={steps} pending />}
    {!pendingQuestion && answer && <article className="investigation-answer" key={answer.message_id}>
      <p className="answer-conclusion">{answer.summary}{!!answer.summary_evidence_ids?.length && <button
        className="inline-proof" aria-label="Open evidence for the answer"
        onClick={() => onEvidence(answer.summary_evidence_ids ?? [])}>Evidence <ArrowUpRight size={13} /></button>}</p>
      {answer.simulation_offer && <button className="button primary plan-link" disabled={loading} onClick={() => onPlanning(answer, questionHeading.current)}>
        <GitFork size={17} /> {answer.referenced_simulation_id && !answer.preview_result_id ? 'Return to plan comparison' : 'Compare plans'} <ArrowRight size={16} />
      </button>}
      {answer.intent === 'investigate' && !answer.simulation_offer &&
        <button className="button primary plan-link" disabled={loading} onClick={() => onPlanning(answer, questionHeading.current)}>
          <ChartNoAxesCombined size={17} /> Set a service goal <ArrowRight size={16} />
        </button>}
      {figures.length > 0 && <section className="analysis-figures" aria-label="Verified figures">
        <h2>Synthetic records</h2>
        <div className="analysis-figure-grid">
          {figures.map(({ label, value, unit, note, receipts }) => {
            const ids = receipts.flatMap((receipt) => receipt ? [receipt.id] : [])
            const chart = matchingChart(answer.charts, ids, evidence)
            return <section className="analysis-figure" key={label} aria-label={label}>
              <h3>{label}</h3><div className="analysis-figure-value">{number.format(value)} {unit && <small>{unit}</small>}</div>
              {note && <p>{note}</p>}
              <div className="analysis-figure-actions">
                <button type="button" className="text-button" aria-label={'Open evidence for ' + label}
                  onClick={() => onEvidence(ids)}>Proof <ArrowUpRight size={13} /></button>
                {chart >= 0 && <button type="button" className="text-button" aria-label={'View chart for ' + label}
                  onClick={() => focusContent(document.getElementById('investigation-chart-' + chart))}>Chart <ChartNoAxesCombined size={14} /></button>}
              </div>
            </section>
          })}
        </div>
      </section>}
      {answer.findings.length > 0 && <details className="supporting-findings" open={findingsOpen ?? !figures.length}
        onToggle={(event) => onFindingsToggle(answer.message_id, event.currentTarget.open)}>
        <summary><span>Supporting findings</span><span>{answer.findings.length}</span></summary>
        <ol className="findings">
        {answer.findings.slice(0, figures.length || expanded === answer.message_id ? undefined : 3).map((item, index) => {
          const chartIndex = matchingChart(answer.charts, item.evidence_ids, evidence)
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
        </ol>
        {!figures.length && answer.findings.length > 3 && <button className="text-button show-findings" type="button"
        aria-expanded={expanded === answer.message_id} onClick={() => setExpanded(expanded === answer.message_id ? null : answer.message_id)}>
        {expanded === answer.message_id ? 'Show fewer findings' : 'Show all findings'}
        </button>}
      </details>}

      {answer.charts.length > 0 && <div className="investigation-charts" aria-label="Charts for this investigation">
        {answer.charts.map((chart, index) => <div key={chart.id} id={'investigation-chart-' + index}
          className="investigation-chart" tabIndex={-1}>
          <ChartCard chart={chart} openEvidence={onEvidence} highlighted={!!chartRelationship(chart, related, evidence)} />
        </div>)}
      </div>}
      <div className="investigation-details">
        {!!answer.next_steps?.length && <details className="small-details"><summary>Other next steps</summary>
          <ul>{answer.next_steps.map((item, index) => <li key={index}>{item.text}{item.evidence_ids.length > 0 &&
            <button className="inline-proof" aria-label={'Open evidence for next step ' + (index + 1)}
              onClick={() => onEvidence(item.evidence_ids)}><ArrowUpRight size={14} />Proof</button>}</li>)}</ul>
        </details>}
        {answer.limitations.length > 0 && <details className="small-details">
          <summary>What these records can tell us</summary><ul>{answer.limitations.map((line) => <li key={line}>{line}</li>)}</ul>
        </details>}
        {steps.length > 0 && <details className="small-details"><summary>How this answer was checked</summary>
          <InvestigationMap steps={steps} pending={false} />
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
      <h2>Start with a question</h2>
      <div className="suggestions">{suggestions.map((suggestion, index) => {
        const Icon = [ChartNoAxesCombined, GitFork, ArrowDownRight][index % 3]
        return <button key={suggestion} className="suggestion" type="button" disabled={loading}
          onClick={() => void ask(suggestion)}><Icon size={18} /><span>{suggestion}</span><ArrowUpRight size={15} /></button>
      })}</div>
    </div>}
    {!active && challenge}
    {!active && <CampusPreview departments={departments} onOpen={onLab} />}
  </section>
}
