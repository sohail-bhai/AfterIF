import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowDownRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardCheck, Clock3, Database, FlaskConical, GitFork, History, LayoutGrid, MessageSquare,
  ReceiptText, Search, Settings2, UsersRound,
} from 'lucide-react'
import { api, number, printDate } from './api'
import { AnalystPanel } from './components/Analyst'
import { ChartCard } from './components/Charts'
import { Decisions, DraftDrawer } from './components/Decisions'
import { DemoControls } from './components/DemoControls'
import { EvidenceDrawer, getEvidence } from './components/Evidence'
import { Futures, SAVED_JOB, SAVED_SUBMISSION } from './components/Futures'
import type { Answer, Conversation, Evidence, Exchange, Health, Metadata, Overview, PlanResult, Simulation, ToolStep } from './types'

type Page = 'overview' | 'history' | 'planning' | 'decisions' | 'methods'
const NAV = [
  { page: 'overview', title: 'Workspace', Icon: LayoutGrid },
  { page: 'history', title: 'Conversation', Icon: History },
  { page: 'planning', title: 'Parallel Futures', Icon: GitFork },
  { page: 'decisions', title: 'Decisions', Icon: ClipboardCheck },
] as const
const TITLES: Record<Page, string> = {
  overview: 'Wellbeing intelligence', history: 'Conversation', planning: 'Parallel Futures',
  decisions: 'Decisions', methods: 'Data & methodology',
}
const METRIC_ICONS = [Clock3, ClipboardCheck, ArrowDownToLine, UsersRound]
const ANCHOR_ICONS = [ChartNoAxesCombined, GitFork, Clock3]
const CHAT_KEY = 'afterif-conversation'
const OFFLINE_KEY = 'afterif-offline-analyst'

function App() {
  const [page, setPage] = useState<Page>('overview')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [metadata, setMetadata] = useState<Metadata | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [weeks, setWeeks] = useState(8)
  const [department, setDepartment] = useState('')
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null)
  const [chatId, setChatId] = useState<string | null>(null)
  const [scopeChanged, setScopeChanged] = useState(false)
  const [snapshotPending, setSnapshotPending] = useState(false)
  const [busy, setBusy] = useState(false)
  const [traceId, setTraceId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ToolStep[]>([])
  const [pendingQuestion, setPendingQuestion] = useState('')
  const [chatError, setChatError] = useState('')
  const [pageError, setPageError] = useState('')
  const [retry, setRetry] = useState(0)
  const [evidence, setEvidence] = useState<Evidence[] | null>(null)
  const [draft, setDraft] = useState<{ result: Simulation; plan: PlanResult } | null>(null)
  const [highlight, setHighlight] = useState<string | null>(null)
  const [offline, setOffline] = useState(() => sessionStorage.getItem(OFFLINE_KEY) === 'true')
  const [demoOpen, setDemoOpen] = useState(false)
  const [resetBusy, setResetBusy] = useState(false)
  const [resetError, setResetError] = useState('')
  const [simulationBusy, setSimulationBusy] = useState(false)
  const composer = useRef<HTMLTextAreaElement>(null)
  const latest = exchanges.at(-1)?.answer
  const selected = exchanges.find(({ answer }) => answer.message_id === selectedMessageId)?.answer ?? latest
  const viewingInvestigation = !!selected && selectedMessageId !== 'baseline'
  const planningContext = useMemo(() => selected && scopeChanged && overview ?
    { ...selected.context, scope: overview.scope } : selected?.context, [selected, overview, scopeChanged])

  useEffect(() => {
    let active = true
    async function initialize() {
      try {
        const status = await api<Health>('/health')
        if (!active) return
        setHealth(status)
        const meta = await api<Metadata>('/metadata')
        if (!active) return
        setMetadata(meta)
        const previous = sessionStorage.getItem(CHAT_KEY)
        if (previous) {
          const saved = await api<Conversation>('/conversations/' + previous).catch(() => null)
          if (saved && active) {
            setChatId(saved.id)
            setExchanges(saved.exchanges)
          }
        }
      } catch (error) {
        if (active) setPageError(String(error instanceof Error ? error.message : error))
      }
    }
    void initialize()
    return () => { active = false }
  }, [retry])

  useEffect(() => {
    if (!health) return
    let active = true
    const params = new URLSearchParams({ weeks: String(weeks) })
    if (department) params.set('department_id', department)
    api<Overview>('/overview?' + params.toString()).then((data) => {
      if (active) { setOverview(data); setPageError('') }
    }).catch((error: Error) => {
      if (active) setPageError(error.message)
    }).finally(() => {
      if (active) setSnapshotPending(false)
    })
    return () => { active = false }
  }, [health, weeks, department, retry])

  useEffect(() => {
    if (!traceId) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      const completed = await api<ToolStep[]>('/chat/progress/' + traceId, {
        signal: controller.signal,
      }).catch(() => null)
      if (!controller.signal.aborted) {
        if (completed) setProgress(completed)
        timer = setTimeout(refresh, 240)
      }
    }
    timer = setTimeout(refresh, 180)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [traceId])

  function showPage(next: Page) {
    setPage(next)
    window.scrollTo({ top: 0 })
  }

  async function openProof(ids: string[]) {
    try {
      setEvidence(await getEvidence(ids))
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'The evidence receipt is unavailable.')
    }
  }

  async function ask(question: string, simulationId?: string) {
    if (!overview || busy || snapshotPending) return false
    const run = crypto.randomUUID()
    setBusy(true)
    setProgress([])
    setTraceId(run)
    setPendingQuestion(question)
    setChatError('')
    const scope = (!chatId || scopeChanged) && !simulationId ? overview.scope : undefined
    try {
      const answer = await api<Answer>('/chat', {
        method: 'POST', body: JSON.stringify({
          conversation_id: chatId, message: question, context_patch: scope ? { scope } : undefined,
          simulation_result_id: simulationId, trace_id: run, offline,
        }),
      })
      setChatId(answer.conversation_id)
      sessionStorage.setItem(CHAT_KEY, answer.conversation_id)
      setExchanges((old) => [...old.slice(-23), { question, answer }])
      setSelectedMessageId(answer.message_id)
      setScopeChanged(false)
      return true
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'The analyst is temporarily unavailable.')
      return false
    } finally {
      setBusy(false)
      setPendingQuestion('')
      setTraceId(null)
    }
  }

  function resetConversation() {
    setChatId(null)
    setExchanges([])
    setSelectedMessageId(null)
    setChatError('')
    sessionStorage.removeItem(CHAT_KEY)
    composer.current?.focus()
  }

  async function resetDemo() {
    if (busy || simulationBusy || resetBusy) return
    setResetBusy(true)
    setResetError('')
    try {
      await api('/workspace/reset', { method: 'POST', body: '{}' })
      for (const key of [CHAT_KEY, SAVED_JOB, SAVED_SUBMISSION]) sessionStorage.removeItem(key)
      window.location.assign('/')
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'The demo session could not be reset.')
      setResetBusy(false)
    }
  }

  const analyst = overview && metadata && <AnalystPanel exchanges={exchanges} suggestions={metadata.supported_questions}
    inputRef={composer} onAsk={ask} onEvidence={openProof} progress={progress} pendingQuestion={pendingQuestion}
    onPlanning={(answer) => { setSelectedMessageId(answer.message_id); showPage('planning') }}
    onReset={resetConversation} loading={busy || snapshotPending} error={chatError}
    offline={offline} providerMode={health?.provider_mode ?? 'demo'} />

  return (
    <div className="shell">
      <a href="#main-content" className="skip-link">Skip to workspace</a>
      <aside className="sidebar">
        <button className="brand" onClick={() => showPage('overview')} aria-label="AFTERIF workspace">
          <span className="brand-icon"><GitFork size={21} strokeWidth={2.2} /></span>
          <span>AFTER<span className="brand-accent">IF</span><small>Explore before you decide.</small></span>
        </button>
        <nav className="nav-main" aria-label="Main navigation">
          {NAV.map(({ page: name, title, Icon }) => <button key={name} type="button" className="nav-button"
            aria-label={title} title={title} aria-current={page === name ? 'page' : undefined} onClick={() => showPage(name)}>
            <Icon size={18} /><span>{title}</span>{page === name && <ChevronRight className="nav-chevron" size={15} />}
          </button>)}
        </nav>
        <div className="sidebar-footer">
          <button className="nav-button" aria-label="Data & methodology" title="Data & methodology"
            aria-current={page === 'methods' ? 'page' : undefined} onClick={() => showPage('methods')}>
            <Database size={17} /><span>Data & methodology</span>
          </button>
          <div className="persona">
            <span className="avatar">SW</span>
            <div><strong>Head of Student Wellbeing</strong><small>Demo persona</small></div>
          </div>
        </div>
      </aside>
      <main id="main-content" className="main-content">
        <header className="topbar">
          <div className="breadcrumbs"><span>Team 74</span><ChevronRight size={14} /><span>{TITLES[page]}</span></div>
          <div className="top-indicators"><span className="pill demo-pill"><FlaskConical size={14} />Synthetic demo data</span>
            <button className="icon-button demo-settings" aria-label="Demo controls" title="Demo controls"
              onClick={() => { setResetError(''); setDemoOpen(true) }}>
              <Settings2 size={19} />
            </button>
          </div>
        </header>
        <div className="page">
          {page !== 'overview' && <div className={'page-intro' + (page === 'planning' ? ' lab-page-intro' : '')}>
            <div>
              <h1>{TITLES[page]}</h1>
              <p>{page === 'planning' ? 'Start with one university. Explore what changes under different interventions.' :
                page === 'decisions' ? 'Review proposed actions and local approvals.' :
                page === 'history' ? 'Evidence and context from your current investigation.' :
                'Sources, definitions, and assumptions for the synthetic workspace.'}</p>
            </div>
          </div>}
          {page === 'overview' && !overview && <div className="page-intro"><h1>Wellbeing intelligence</h1></div>}
          {pageError && <div className="error-banner" role="alert">{pageError}
            <button className="text-button" onClick={() => { setPageError(''); setRetry((value) => value + 1) }}>Retry</button>
          </div>}
          {!overview && !pageError && <p className="loading" role="status"><span className="spinner" /> Loading the synthetic workspace…</p>}
          {page === 'overview' && overview && <>
            <section className="story-hero" aria-label="Competition challenge scenario">
              <div className="story-title">
                <p className="story-tag"><span /> Alderbridge University</p>
                <h1>Wellbeing intelligence</h1>
                <p>Find what’s holding up first appointments.</p>
              </div>
              <div className="story-evidence">
                <p>Challenge scenario <span>ServiceNow · Track 05</span></p>
                <div className="story-stats">
                  {overview.scenario_anchors.map((item, index) => {
                    const Icon = ANCHOR_ICONS[index] ?? Clock3
                    return <div className="story-stat" key={item.label}><Icon size={18} />
                      <strong>{item.value}</strong><small>{item.label}</small></div>
                  })}
                </div>
              </div>
            </section>

            <div className="investigation-bar">
              <div><MessageSquare size={18} /><h2>Investigation workspace</h2></div>
              <div className="intro-actions">
                <label className="select-wrap"><CalendarDays size={16} /><span className="sr-only">Reporting window</span>
                  <select value={weeks} disabled={busy || snapshotPending} onChange={(event) => {
                    setWeeks(Number(event.target.value)); setScopeChanged(true); setSnapshotPending(true); setSelectedMessageId('baseline')
                  }}>
                    {[4, 8, 12, 16, 24].map((item) => <option key={item} value={item}>Last {item} weeks</option>)}
                  </select><ChevronDown size={14} className="select-chevron" />
                </label>
                <button className="button primary" onClick={() => composer.current?.focus()} disabled={!overview}>
                  <MessageSquare size={16} /> Ask analyst
                </button>
              </div>
            </div>

            <div className="workspace-grid investigation-grid">
              {analyst}
              <section className="analytics-stack" aria-labelledby="evidence-canvas-title">
                <div className="canvas-heading">
                  <div>
                    <h2 id="evidence-canvas-title">Investigation canvas</h2>
                    <p className="subtle">{viewingInvestigation ? 'Charts and source receipts for this question' : 'Baseline demand and first-appointment activity'}</p>
                  </div>
                  {viewingInvestigation ? (
                    <button className="text-button" onClick={() => setSelectedMessageId('baseline')}>
                      <ArrowDownRight size={14} /> View baseline
                    </button>
                  ) : <a className="text-button" href="#operational-snapshot">Operational snapshot <ArrowDownRight size={14} /></a>}
                </div>
                {viewingInvestigation && selected ? (
                  selected.charts.length > 0 ?
                    selected.charts.map((chart) => <div className="chart-reveal" key={chart.id}>
                      <ChartCard chart={chart} openEvidence={openProof} />
                    </div>) :
                    <section className="card info-card">
                      <h2>Investigation evidence</h2>
                      <p>{selected.evidence.length ? 'Open the evidence linked to each finding in the conversation.' :
                        'A supported measure and a measurable reporting window will populate this canvas.'}</p>
                    </section>
                ) : <ChartCard key={overview.charts[0].id} chart={overview.charts[0]} openEvidence={openProof} />}
              </section>
            </div>

            <div className="snapshot-title supporting-snapshot" id="operational-snapshot">
              <div><h2>Operational snapshot</h2><span>As of {printDate(overview.scope.period.end, true)}</span></div>
              {metadata && <label className="select-wrap compact">
                <Search size={15} /><span className="sr-only">Source department</span>
                <select value={department} disabled={busy || snapshotPending} onChange={(event) => {
                  setDepartment(event.target.value); setScopeChanged(true); setSnapshotPending(true); setSelectedMessageId('baseline')
                }}>
                  <option value="">All departments</option>{metadata.departments.map((item) => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))}
                </select><ChevronDown size={14} className="select-chevron" />
              </label>}
            </div>
            <section className="metrics" aria-label="Synthetic operational metrics">
              {overview.metrics.map((metric, index) => {
                const Icon = METRIC_ICONS[index] ?? ChartNoAxesCombined
                return <article className="card metric" key={metric.id}>
                  <div className="metric-top"><span className={'metric-icon ' + metric.id}><Icon size={17} /></span>
                    <button className="icon-button subtle-button" aria-label={'Open evidence for ' + metric.label}
                      title="Open evidence" onClick={() => void openProof(metric.evidence_ids)}><ArrowUpRight size={17} /></button>
                  </div>
                  <h3>{metric.label}</h3>
                  <div className="metric-value">{metric.value === null ? '—' : number.format(metric.value)}
                    {metric.unit === 'days' && metric.value !== null && <span> days</span>}
                  </div>
                  <p className={index === 2 && metric.detail.startsWith('+') ? 'metric-change' : ''}>
                    {index === 2 && metric.detail.startsWith('+') && <ArrowUpRight size={14} />}{metric.detail}
                  </p>
                </article>
              })}
            </section>
            {overview.charts.slice(1).map((chart) => <ChartCard key={chart.id} chart={chart} openEvidence={openProof} />)}
          </>}
          {page === 'history' && <div className="workspace-grid">
            <section className="card info-card">
              <h2>Current investigation</h2>
              {exchanges.length === 0 && <p>Questions you ask the analyst appear here.</p>}
              <div className="history-list">{exchanges.map(({ question, answer }) => (
                <button key={answer.message_id} className="history-item" onClick={() => {
                  setSelectedMessageId(answer.message_id); showPage('overview')
                }}><span>{question}<small>{answer.intent.replaceAll('_', ' ')}</small></span><ChevronRight size={17} /></button>
              ))}</div>
            </section>
            {analyst}
          </div>}
          {overview && metadata && <div hidden={page !== 'planning'}><Futures overview={overview} departments={metadata.departments}
            active={page === 'planning'} context={planningContext} onBusyChange={setSimulationBusy}
            chatResultId={scopeChanged ? null : selected?.preview_result_id ?? selected?.referenced_simulation_id} onEvidence={openProof}
            onDiscuss={(result) => {
              showPage('overview')
              void ask('Explain why you recommended this intervention and which checks matter most.', result.id)
            }}
            onDraft={(result, plan) => setDraft({ result, plan })} /></div>}
          {page === 'decisions' && health && <Decisions highlight={highlight} onEvidence={openProof} />}
          {page === 'methods' && metadata && <div className="methods-grid">
            <section className="card info-card">
              <div className="section-marker"><Database size={20} /><h2>Synthetic source records</h2></div>
              <p>Alderbridge University is fictitious. The scenario strip summarizes the Team 74 Track 05 challenge.
                The workspace calculates its measurements from a separate seeded history of routine first appointments.</p>
              <dl className="receipt-fields">
                <div><dt>Dataset</dt><dd>{metadata.dataset.version}</dd></div>
                <div><dt>Seed</dt><dd>{metadata.dataset.seed}</dd></div>
                <div><dt>Published history</dt><dd>{printDate(metadata.dataset.history_start)}–{printDate(metadata.dataset.as_of, true)}</dd></div>
                <div><dt>Content hash</dt><dd title={metadata.dataset.content_hash}>{metadata.dataset.content_hash.slice(0, 16)}…</dd></div>
              </dl>
              <p>Department wait comparisons require at least {metadata.minimum_cohort_n} completed waits. Cumulative queue ages start
                at the original request. Source department identifies where the referral entered the shared routine pool.</p>
              <div className="section-marker"><ReceiptText size={19} /><h2>Reading the evidence</h2></div>
              <p>Open Proof on a chart, metric, or finding to see its period, sample, source tables, and calculation. P90 is the wait
                at or below which 90% of completed first visits fall. Pending ages are reported separately.</p>
            </section>
            <section className="card info-card">
              <h2>Source departments</h2>
              <ul className="department-list">{metadata.departments.map((item) => (
                <li key={item.id}><span>{item.name}</span><small>Schema {item.source_schema}</small></li>
              ))}</ul>
            </section>
          </div>}
          <footer className="page-footer"><span>AFTERIF · Team 74</span><span>Routine first appointments · Synthetic workspace</span></footer>
        </div>
      </main>
      {evidence && <EvidenceDrawer evidence={evidence} onClose={() => setEvidence(null)} />}
      {draft && <DraftDrawer result={draft.result} plan={draft.plan} onClose={() => setDraft(null)}
        onSaved={(id) => { setHighlight(id); setDraft(null); showPage('decisions') }} />}
      {demoOpen && <DemoControls configured={health?.provider_mode === 'configured'} offline={offline}
        busy={busy || simulationBusy} resetting={resetBusy} error={resetError} onClose={() => setDemoOpen(false)}
        onOffline={(next) => { setOffline(next); sessionStorage.setItem(OFFLINE_KEY, String(next)) }}
        onReset={() => void resetDemo()} />}
    </div>
  )
}

export default App
