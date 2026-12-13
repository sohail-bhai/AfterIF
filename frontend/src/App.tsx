import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowDownToLine, ArrowUpRight, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronRight,
  ClipboardCheck, Clock3, Database, FileText, FlaskConical, GitFork, History, LayoutGrid, PanelLeftClose, PanelLeftOpen,
  MoreHorizontal, Radio, ReceiptText, Search, Settings2, UsersRound,
} from 'lucide-react'
import { api, number, printDate } from './api'
import { AnalystPanel } from './components/Analyst'
import { BrandMark } from './components/BrandMark'
import { ChartCard } from './components/Charts'
import { Decisions, DraftDrawer } from './components/Decisions'
import { DemoControls } from './components/DemoControls'
import { EvidenceDrawer, getEvidence } from './components/Evidence'
import { Futures, SAVED_JOB, SAVED_PLAN, SAVED_SUBMISSION } from './components/Futures'
import { shareLayout } from './components/labModel'
import { Reports } from './components/Reports'
import { goalReason, type Solution } from './components/solutions'
import { SignalsWorkspace } from './components/SignalsWorkspace'
import { ConnectionDetails, UniversityOnboarding, loadProfile, PROFILE, type Profile } from './components/UniversityOnboarding'
import type { Briefing, Signal, Answer, Conversation, Evidence, Exchange, Health, Metadata, Overview, PlanResult, Simulation, ToolStep } from './types'

type Page = 'signals' | 'overview' | 'history' | 'planning' | 'decisions' | 'reports' | 'methods'
const NAV = [
  { page: 'signals', title: 'Signals', short: 'Discover', Icon: Radio },
  { page: 'overview', title: 'Workspace', short: 'Understand', Icon: LayoutGrid },
  { page: 'planning', title: 'Explore possible futures', short: 'Explore', Icon: GitFork },
  { page: 'decisions', title: 'Decisions', short: 'Decide', Icon: ClipboardCheck },
  { page: 'reports', title: 'Reports', short: 'Reports', Icon: FileText },
  { page: 'history', title: 'Investigation history', short: 'History', Icon: History },
  { page: 'methods', title: 'Data & methodology', short: 'Data', Icon: Database },
] as const
const TITLES: Record<Page, string> = {
  signals: 'Signals', overview: 'Workspace', history: 'Investigation history', planning: 'Explore possible futures',
  decisions: 'Decisions', reports: 'Reports', methods: 'Data & methodology',
}
const METRIC_ICONS = [Clock3, ClipboardCheck, ArrowDownToLine, UsersRound]
const CHAT_KEY = 'afterif-conversation'
const OFFLINE_KEY = 'afterif-offline-analyst'
const ENTRY_KEY = 'afterif-planning-entry'

type PlanningEntry = { version: string; origin: Signal | null; option?: Solution; direct: boolean; page: 'planning' | null }

/** The problem and selected solution that the planning screen was working on in this tab. */
function readEntry(): PlanningEntry | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ENTRY_KEY) ?? 'null') as PlanningEntry | null
    if (!saved || typeof saved.version !== 'string' || typeof saved.direct !== 'boolean') return null
    return saved
  } catch {
    return null
  }
}

function App() {
  const [auditThread, setAuditThread] = useState('')
  const [planThread, setPlanThread] = useState('')
  const [page, setPage] = useState<Page>('signals')
  const [profile, setProfile] = useState<Profile | null>(loadProfile)
  const [brief, setBrief] = useState<Briefing | null>(null)
  const [signalError, setSignalError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [origin, setOrigin] = useState<Signal | null>(null)
  const [option,setOption] = useState<Solution | undefined>()
  const [direct, setDirect] = useState(false)
  const [chatSource, setChatSource] = useState<Exchange | null>(null)
  const [signalReturn, setSignalReturn] = useState<{ signal: Signal; solutions: boolean } | null>(null)
  const [entry, setEntry] = useState<PlanningEntry | null>(readEntry)
  const [restoring, setRestoring] = useState(() => readEntry() !== null)
  const [navExpanded, setNavExpanded] = useState(false)
  const [operationalOpen, setOperationalOpen] = useState(false)
  const [overview, setOverview] = useState<Overview | null>(null)
  const [metadata, setMetadata] = useState<Metadata | null>(null)
  const [health, setHealth] = useState<Health | null>(null)
  const [weeks, setWeeks] = useState(8)
  const [department, setDepartment] = useState('')
  const [exchanges, setExchanges] = useState<Exchange[]>([])
  const [questionDraft, setQuestionDraft] = useState('')
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null)
  const [findingsDisclosure, setFindingsDisclosure] = useState<Record<string, boolean>>({})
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
  const main = useRef<HTMLElement>(null)
  const scrollPositions = useRef<Partial<Record<Page, number>>>({})
  const nextScroll = useRef<number | null>(null)
  const inFlight = useRef(false)
  const selectedExchange = exchanges.find(({ answer }) => answer.message_id === selectedMessageId) ?? exchanges.at(-1)
  const selected = selectedExchange?.answer
  const contextPeriod = (scopeChanged ? overview?.scope : selected?.context.scope ?? overview?.scope)?.period
  const planningContext = useMemo(() => {
    if (!chatSource) return undefined
    return scopeChanged && overview ? { ...chatSource.answer.context, scope: overview.scope } : chatSource.answer.context
  }, [chatSource, overview, scopeChanged])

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
    if (!metadata || !profile || page !== 'signals' || brief) return
    const controller = new AbortController()
    api<Briefing>('/signals', { signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return
      if (result.content_hash !== metadata.dataset.content_hash || result.as_of !== metadata.dataset.as_of) {
        throw new Error('The dataset changed. Reload the workspace.')
      }
      setBrief(result)
    }).catch(error => { if (!controller.signal.aborted) setSignalError(error.message) })
    return () => controller.abort()
  }, [metadata, profile, page, brief, refresh])

  useEffect(() => {
    if (!health) return
    let active = true
    const params = new URLSearchParams({ weeks: String(weeks) })
    if (department) department.split(',').forEach(id => params.append('department_id', id))
    api<Overview>('/overview?' + params.toString()).then((data) => {
      if (active) { setOverview(data); setPageError('') }
    }).catch((error: Error) => {
      if (active) setPageError(error.message)
    }).finally(() => {
      if (active) setSnapshotPending(false)
    })
    return () => { active = false }
  }, [health, weeks, department, retry])

  // Restore the problem, solution and planning screen only when the dataset still matches the save.
  useEffect(() => {
    if (!entry || !overview || !profile) return
    setEntry(null)
    setRestoring(false)
    if (entry.version !== overview.dataset.version) {
      sessionStorage.removeItem(ENTRY_KEY)
      return
    }
    setOrigin(entry.origin)
    setOption(entry.option)
    setDirect(entry.direct)
    if (entry.page === 'planning') {
      nextScroll.current = 0
      setPage('planning')
    }
  }, [entry, overview, profile])

  useEffect(() => {
    if (!overview) return
    const saved: PlanningEntry = { version: overview.dataset.version, origin, option, direct,
      page: page === 'planning' ? 'planning' : null }
    try {
      sessionStorage.setItem(ENTRY_KEY, JSON.stringify(saved))
    } catch { /* The workspace still works without saved navigation. */ }
  }, [overview, origin, option, direct, page])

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

  useLayoutEffect(() => {
    if (nextScroll.current === null) return
    main.current?.focus({ preventScroll: true })
    window.scrollTo({ top: nextScroll.current, behavior: 'instant' })
    nextScroll.current = null
  }, [page])

  function showPage(next: Page, fromTop = false, keepSignalReturn = false) {
    if (next === page) {
      if (fromTop) window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    if (next === 'signals' && !keepSignalReturn) setSignalReturn(null)
    if (next === 'signals' && profile) {
      setSignalError('')
    }
    scrollPositions.current[page] = window.scrollY
    nextScroll.current = fromTop ? 0 : scrollPositions.current[next] ?? 0
    setPage(next)
  }

  async function openProof(ids: string[]) {
    try {
      setEvidence(await getEvidence(ids))
    } catch (error) {
      setPageError(error instanceof Error ? error.message : 'The evidence receipt is unavailable.')
    }
  }

  async function ask(question: string, simulationId?: string, signal?: Signal) {
    if (!overview || inFlight.current || snapshotPending) return false
    inFlight.current = true
    const run = crypto.randomUUID()
    setBusy(true)
    setProgress([])
    setTraceId(run)
    setPendingQuestion(question)
    setChatError('')
    setOperationalOpen(false)
    const scope = !signal && (!chatId || scopeChanged) && !simulationId ? overview.scope : undefined
    try {
      const answer = await api<Answer>('/chat', {
        method: 'POST', body: JSON.stringify({
          conversation_id: signal ? null : chatId, message: question, signal_id: signal?.id,
          context_patch: scope ? { scope } : undefined,
          simulation_result_id: simulationId, trace_id: run, offline,
        }),
      })
      if (signal) setChatSource({ question, answer })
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
      inFlight.current = false
      setBusy(false)
      setPendingQuestion('')
      setTraceId(null)
    }
  }

  function fromSignal(signal: Signal, simulate: boolean, selectedOption?: Solution) {
    setSignalReturn(null)
    if (!simulate) resetConversation()
    setChatSource(null)
    setOrigin(signal)
    setOption(selectedOption)
    setDirect(simulate)
    setWeeks(8)
    setDepartment(signal.context.scope.department_ids.join(','))
    setScopeChanged(false)
    if (simulate) {
      showPage('planning', true)
    } else {
      showPage('overview', true)
      void ask(signal.question, undefined, signal)
    }
  }

  function resetConversation() {
    setOrigin(null)
    setOption(undefined)
    setDirect(false)
    setChatSource(null)
    setChatId(null)
    setExchanges([])
    setSelectedMessageId(null)
    setFindingsDisclosure({})
    setQuestionDraft('')
    setChatError('')
    setScopeChanged(false)
    sessionStorage.removeItem(CHAT_KEY)
    window.scrollTo({ top: 0, behavior: 'instant' })
    composer.current?.focus()
  }

  async function resetDemo() {
    if (busy || simulationBusy || resetBusy) return
    setResetBusy(true)
    setResetError('')
    try {
      await api('/workspace/reset', { method: 'POST', body: '{}' })
      for (const key of [CHAT_KEY, SAVED_JOB, SAVED_SUBMISSION, SAVED_PLAN, ENTRY_KEY]) sessionStorage.removeItem(key)
      window.location.assign('/')
    } catch (error) {
      setResetError(error instanceof Error ? error.message : 'The demo session could not be reset.')
      setResetBusy(false)
    }
  }

  const scopeControls = metadata && <>
    <label className="select-wrap">
      <CalendarDays size={16} /><span className="sr-only">Reporting window</span>
      <select value={weeks} disabled={busy || snapshotPending} onChange={(event) => {
        setWeeks(Number(event.target.value)); setScopeChanged(true); setSnapshotPending(true)
      }}>
        {[4, 8, 12, 16, 24].map((item) => <option key={item} value={item}>Last {item} weeks</option>)}
      </select><ChevronDown size={14} className="select-chevron" />
    </label>
    <label className="select-wrap">
      <Search size={16} /><span className="sr-only">Source department</span>
      <select value={department} disabled={busy || snapshotPending} onChange={(event) => {
        setDepartment(event.target.value); setScopeChanged(true); setSnapshotPending(true)
      }}>
        <option value="">All departments</option>
        {department.includes(',') && <option value={department}>{department.split(',').map(id =>
          metadata.departments.find(item => item.id === id)?.name).join(', ')}</option>}
        {metadata.departments.map((item) =>
          <option key={item.id} value={item.id}>{item.name}</option>)}
      </select><ChevronDown size={14} className="select-chevron" />
    </label>
  </>

  if (!profile) {
    if (pageError) return <main className="page" role="alert">{pageError} <button onClick={() => window.location.reload()}>Retry</button></main>
    if (!metadata) return <main className="page" role="status">Opening AFTERIF…</main>
    return <UniversityOnboarding metadata={metadata} onDone={(saved, data) => {
      try {
        localStorage.setItem(PROFILE, JSON.stringify(saved))
      } catch {
        setPageError('This browser blocked local storage. The profile is available for this session.')
      }
      setProfile(saved)
      setSignalError('')
      setBrief(data)
      showPage('signals', true)
      window.scrollTo(0, 0)
    }}/>
  }

  return (
    <div className={'shell' + (navExpanded ? ' nav-expanded' : '')}>
      <a href="#main-content" className="skip-link">Skip to workspace</a>
      <aside className="sidebar">
        <button className="brand" onClick={() => showPage('signals', true)} aria-label="AFTERIF workspace">
          <span className="brand-icon"><BrandMark size={27} /></span>
          <span className="brand-name">AFTERIF</span>
        </button>
        <nav className="nav-main" id="workspace-navigation" aria-label="Main navigation">
          {NAV.slice(0,4).map(({ page: name, title, short, Icon }) => <button key={name} type="button" className="nav-button"
            aria-label={name === 'planning' ? short : short + ' · ' + title} title={title} aria-current={page === name ? 'page' : undefined} onClick={() => showPage(name)}>
            <Icon size={20} strokeWidth={1.7} /><span className="nav-short" aria-hidden="true">{short}</span>
            <span className="nav-long" aria-hidden="true">{short}</span>
          </button>)}
          <button className="nav-button" popoverTarget="journey-library" aria-label="More tools">
            <MoreHorizontal size={20}/><span className="nav-short">More</span><span className="nav-long">More tools</span>
          </button>
          <div popover="auto" id="journey-library">{NAV.slice(4).map(item => <button key={item.page} className="text-button" onClick={() => {
            document.getElementById('journey-library')?.hidePopover()
            showPage(item.page)
          }}><item.Icon size={16}/>{item.title}</button>)}</div>
        </nav>
        <div className="sidebar-footer">
          <button type="button" className="nav-expand" aria-controls="workspace-navigation" aria-expanded={navExpanded}
            aria-label={navExpanded ? 'Collapse navigation' : 'Expand navigation'} title={navExpanded ? 'Collapse navigation' : 'Expand navigation'}
            onClick={() => setNavExpanded((expanded) => !expanded)}>
            {navExpanded ? <PanelLeftClose size={19} /> : <PanelLeftOpen size={19} />}
            <span>Collapse</span>
          </button>
        </div>
      </aside>

      <main id="main-content" className="main-content" tabIndex={-1} ref={main}>
        <header className="topbar">
          <div className="breadcrumbs">
            <span className="top-wordmark"><BrandMark size={20} />AFTERIF</span>
            <span className="workspace-name">{profile.name}</span>
            <ChevronRight size={15} aria-hidden="true" /><button className="text-button thread-trigger" popoverTarget="decision-thread" aria-label="Open decision thread">{NAV.find(item => item.page === page)?.short} ▾</button>
          <div popover="auto" className="decision-thread" id="decision-thread"><b>Decision thread</b>
            <p>{origin?.title ?? brief?.signals[0]?.title ?? 'University wellbeing access'}</p>
            {page === 'decisions' ? <p>{auditThread}</p> : planThread && <p>{planThread}</p>}
            <nav aria-label="Decision journey">{NAV.slice(0,4).map(item => <button key={item.page} className="text-button"
              aria-current={item.page === page ? 'step' : undefined} onClick={() => { document.getElementById('decision-thread')?.hidePopover(); showPage(item.page) }}>{item.short}</button>)}</nav>
          </div>
          </div>
          <div className="top-indicators">
            {contextPeriod && (page === 'overview' || page === 'planning') && <span className="top-context">
              <CalendarDays size={15} /> {printDate(contextPeriod.start)}–{printDate(contextPeriod.end, true)}
            </span>}
            <span className="pill demo-pill"><FlaskConical size={14} />Synthetic demo data</span>
            <button className="icon-button demo-settings" aria-label="Demo controls" title="Demo controls"
              onClick={() => { setResetError(''); setDemoOpen(true) }}>
              <Settings2 size={20} />
            </button>
          </div>
        </header>
        <div className={'page page-' + page}>

          {page !== 'signals' && page !== 'overview' && page !== 'reports' && page !== 'planning' && <div className="page-intro">
            <h1>{TITLES[page]}</h1>
          </div>}
          {pageError && <div className="error-banner" role="alert"><div><strong>Workspace unavailable</strong><p>{pageError}</p></div>
            <button className="text-button" onClick={() => { setPageError(''); setRetry((value) => value + 1) }}>Retry</button>
          </div>}
          {(!overview || !metadata) && !pageError && <div className="workspace-loading" role="status">
            <span className="spinner" /> Loading the synthetic workspace…
            <div className="loading-bars" aria-hidden="true"><i /><i /><i /></div>
          </div>}

          {page === 'signals' && overview && metadata && (brief ?
            <SignalsWorkspace data={brief} actions={{ disabled: busy || simulationBusy || snapshotPending,
              investigate: signal => fromSignal(signal, false), prevent: (signal,key) => fromSignal(signal, true,key),
              compare: signal => { setOption(undefined); fromSignal(signal, true) }, proof: openProof }}
              restore={signalReturn} onRestoreHandled={() => setSignalReturn(null)}
              refresh={() => { setBrief(null); setSignalError(''); setSignalReturn(null); setOrigin(null); setOption(undefined); setDirect(false) }}
              workspace={() => showPage('overview', true)}/> :
            signalError ? <div role="alert">{signalError} <button className="text-button" onClick={() => {
              setSignalError(''); setRefresh(value => value + 1)
            }}>Retry</button></div> : <p role="status">Checking routine service records…</p>)}
          {origin && ((page === 'planning' && !option) || (page === 'overview' && !direct)) && <div className="sig-origin">
            <button className="text-button" onClick={() => { setSignalReturn({ signal: origin, solutions: true }); showPage('signals', true, true) }}>Signals</button>
            <div><b>{origin.title} · {origin.scope_label}</b>
              {page === 'planning' && <p>{goalReason(origin.context.target)} Check the goal and limits, then explore possible futures.</p>}</div>
            <button className="text-button" onClick={() => openProof(origin.evidence_ids)}>Signal evidence</button>
            {page === 'overview' && <button className="text-button" disabled={busy || simulationBusy || snapshotPending}
              onClick={() => {
                if (selected?.context.target) showPage('planning', true)
                else fromSignal(origin, true)
              }}>Explore preventive interventions</button>}
          </div>}
          {page === 'overview' && overview && metadata && <>
            <AnalystPanel selected={selectedExchange}
              suggestions={metadata.supported_questions} departments={metadata.departments} scopeControls={scopeControls}
              findingsOpen={selected && findingsDisclosure[selected.message_id]}
              onFindingsToggle={(id, open) => setFindingsDisclosure((previous) =>
                previous[id] === open ? previous : { ...previous, [id]: open })}
              inputRef={composer} draft={questionDraft} setDraft={setQuestionDraft}
              onAsk={ask} onEvidence={openProof} progress={progress} pendingQuestion={pendingQuestion}
              onPlanning={(answer, source) => shareLayout('decision-question', source, () => {
                flushSync(() => {
                  const returning = Boolean(answer.referenced_simulation_id && !answer.preview_result_id)
                  if (!returning) {
                    const matched = exchanges.find((item) => item.answer.message_id === answer.message_id) ?? { question: selectedExchange?.question ?? '', answer }
                    setDirect(false)
                    setOption(undefined)
                    setOrigin(null)
                    setChatSource(matched)
                  }
                  setSelectedMessageId(answer.message_id)
                  showPage('planning', !answer.referenced_simulation_id || !!answer.preview_result_id)
                })
                return main.current?.querySelector<HTMLElement>('[data-planning-question]') ?? null
              })}
              onLab={(source) => shareLayout('model-plate', source, () => {
                flushSync(() => showPage('planning', true))
                return main.current?.querySelector<HTMLElement>('.lab-panel [data-model-plate]') ?? null
              })}
              onReset={resetConversation} loading={busy || snapshotPending} scopeChanged={scopeChanged}
              error={chatError} offline={offline} providerMode={health?.provider_mode ?? 'demo'}
              challenge={<section className="challenge-strip" aria-label="Competition challenge scenario">
                <div className="challenge-source"><strong>Challenge scenario</strong><span>ServiceNow · Track 05</span></div>
                {overview.scenario_anchors.map((item) => <div className="challenge-stat" key={item.label}>
                  <span>{item.label}</span><strong>{item.value}</strong>
                </div>)}
              </section>} />

            <details className="operational-overview" open={operationalOpen}
              onToggle={(event) => setOperationalOpen(event.currentTarget.open)}>
              <summary><ChartNoAxesCombined size={19} /><span>Operational overview</span>
                <small>As of {printDate(overview.scope.period.end, true)}</small><ChevronDown size={17} />
              </summary>
              {operationalOpen && <div>
                <section className="metrics" aria-label="Synthetic operational metrics">
                  {overview.metrics.map((metric, index) => {
                    const Icon = METRIC_ICONS[index] ?? ChartNoAxesCombined
                    return <article className="metric" key={metric.id}>
                      <div className="metric-top"><span className={'metric-icon ' + metric.id}><Icon size={17} /></span>
                        <button className="icon-button" aria-label={'Open evidence for ' + metric.label}
                          title="Open evidence" onClick={() => void openProof(metric.evidence_ids)}><ArrowUpRight size={17} /></button>
                      </div>
                      <h3>{metric.label}</h3>
                      <div className="metric-value">{metric.value === null ? '—' : number.format(metric.value)}
                        {metric.unit === 'days' && metric.value !== null && <span> days</span>}
                      </div>
                      <p>{metric.detail}</p>
                    </article>
                  })}
                </section>
                <div className="overview-charts">{overview.charts.map((chart) =>
                  <ChartCard key={chart.id} chart={chart} openEvidence={openProof} />)}</div>
              </div>}
            </details>
          </>}

          {page === 'history' && <section className="investigation-history" aria-label="Current investigation">
            {exchanges.length === 0 ? <div className="history-empty"><History size={25} />
              <h2>No investigations yet</h2><p>Questions you ask the analyst appear here.</p>
              <button className="button secondary" onClick={() => showPage('overview', true)}>Open workspace</button>
            </div> : <div className="history-list">{[...exchanges].reverse().map(({ question, answer }) => (
              <button key={answer.message_id} className="history-item" onClick={() => {
                setOrigin(null); setDirect(false); setSelectedMessageId(answer.message_id); showPage('overview', true)
              }}>
                <span>{question}<small>{answer.intent.replaceAll('_', ' ')} · {printDate(answer.context.scope.period.start)}–{printDate(answer.context.scope.period.end)}</small></span>
                <ChevronRight size={18} />
              </button>
            ))}</div>}
          </section>}
          {overview && metadata && <div hidden={page !== 'planning'}><Futures onThread={setPlanThread} overview={overview} departments={metadata.departments}
            solutionKey={origin && direct ? option : undefined} restoring={restoring} active={page === 'planning'}
            originSignal={origin} originProblem={direct || origin ? origin?.title : chatSource?.question}
            signals={brief ? [...brief.signals, ...brief.related] : []}
            onSolution={(key) => setOption(key)} onSignals={() => {
              if (origin) setSignalReturn({ signal: origin, solutions: true })
              showPage('signals', true, true)
            }}
            context={direct && origin ? origin.context : planningContext ?? origin?.context} onBusyChange={setSimulationBusy}
            originQuestion={direct ? undefined : chatSource?.question} onReturn={() => showPage('overview')}
            chatResultId={direct || scopeChanged ? null : chatSource?.answer.preview_result_id ?? chatSource?.answer.referenced_simulation_id} onEvidence={openProof}
            onDiscuss={(result) => {
              showPage('overview', true)
              void ask('Explain the plan checks in this comparison.', result.id)
            }}
            onDraft={(result, plan) => setDraft({ result, plan })} /></div>}
          {page === 'decisions' && health && <Decisions onThread={setAuditThread} highlight={highlight} onEvidence={openProof} onPlanning={() => showPage('planning', true)} />}
          {page === 'reports' && overview && metadata && <Reports overview={overview} workspace={metadata.workspace}
            departments={metadata.departments} scopeControls={scopeControls}
            status={snapshotPending ? 'updating' : pageError ? 'error' : 'ready'} openEvidence={openProof} />}
          {page === 'methods' && metadata && <div className="methods-grid">
            <section className="card info-card">
              <div className="section-marker"><Database size={20} /><h2>Synthetic source records</h2></div>
              <p>Alderbridge University is fictitious. The scenario strip summarizes the Team 74 Track 05 challenge.
                The workspace calculates its measurements from a separate seeded history of routine first appointments.</p>
              <ConnectionDetails/>
              <details className="small-details"><summary>Dataset details</summary><dl className="receipt-fields">
                <div><dt>Dataset</dt><dd>{metadata.dataset.version}</dd></div>
                <div><dt>Seed</dt><dd>{metadata.dataset.seed}</dd></div>
                <div><dt>Published history</dt><dd>{printDate(metadata.dataset.history_start)}–{printDate(metadata.dataset.as_of, true)}</dd></div>
                <div><dt>Content hash</dt><dd title={metadata.dataset.content_hash}>{metadata.dataset.content_hash.slice(0, 16)}…</dd></div>
              </dl></details>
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
        </div>
      </main>
      {evidence && <EvidenceDrawer evidence={evidence} onClose={() => setEvidence(null)} />}
      {draft && <DraftDrawer result={draft.result} plan={draft.plan} onClose={() => setDraft(null)}
        onSaved={(id) => { setHighlight(id); setDraft(null); showPage('decisions') }} />}
      {demoOpen && <DemoControls configured={health?.provider_mode === 'configured'} offline={offline}
        busy={busy || simulationBusy} resetting={resetBusy} error={resetError} onClose={() => setDemoOpen(false)}
        onOffline={(next) => { setOffline(next); sessionStorage.setItem(OFFLINE_KEY, String(next)) }}
        onReplay={() => {
          try { localStorage.removeItem(PROFILE) } catch { /* Session-only profile */ }
          setDemoOpen(false)
          setProfile(null)
          setOrigin(null)
          setDirect(false)
          setBrief(null)
          window.scrollTo(0, 0)
        }} onReset={() => void resetDemo()} />}
    </div>
  )
}

export default App
