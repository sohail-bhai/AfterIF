import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ArrowDownRight, ArrowRight, Check, CircleAlert, GitFork, Maximize2, Minimize2, Network, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { number } from '../api'
import type { Department, Job, PlanResult, QueuePoint, Simulation } from '../types'
import { Campus, WorldPopulation } from './LabPopulation'
import { CampusPlayback, CampusStandby } from './CampusPlayback'
import { BrandMark } from './BrandMark'
import { preferredPlan, shareLayout, type ReviewTransfer, type ReviewView } from './labModel'

const STAGES = ['Initialize', 'Populate', 'Branch', 'Simulate', 'Stress-test', 'Screen', 'Decide']
const STAGE_MS = [1250, 2000, 1800, 3550, 2450, 1750]
const LAST_STAGE = STAGES.length - 1
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const openingQueue = (result: Simulation) =>
  result.run_meta.opening_pending ?? result.baseline.scenarios[0]?.queue?.[0]?.pending ?? null

function QueueLine({ points, max, horizon }: { points: QueuePoint[]; max: number; horizon: number }) {
  const positions = points.map((point) => (3 + point.week * 154 / horizon) + ',' +
    (34 - point.pending / max * 30)).join(' ')
  return <svg className="world-line" viewBox="0 0 160 36" aria-hidden="true" preserveAspectRatio="none">
    <path d="M3 34H157 M3 19H157 M3 4H157 M3 4V34 M80 4V34 M157 4V34" className="world-line-grid" />
    {points.length > 0 && <polyline points={positions} className="world-line-path" />}
  </svg>
}

function BranchPaths({ plans, burst }: { plans: PlanResult[]; burst: boolean }) {
  return <svg className="world-branches" viewBox="0 0 780 52" preserveAspectRatio="none" aria-hidden="true" data-motion>
    {plans.map(({ plan }, index) => {
      const x = (index + .5) * 780 / plans.length
      const path = 'M390 2 C390 31 ' + x + ' 13 ' + x + ' 51'
      return <g key={plan.id}>
        <path d={path} />
        {burst && Array.from({ length: 5 }, (_, dot) => {
          const delay = (dot * .10 + index * .04) + 's'
          return <circle key={dot} r="2.7" className="branch-particle" visibility="hidden">
            <set attributeName="visibility" to="visible" begin={delay} />
            <animateMotion path={path} begin={delay} dur=".8s" fill="freeze" />
          </circle>
        })}
      </g>
    })}
  </svg>
}

function Worlds({ result, choice, stage, week, animate }: {
  result: Simulation; choice: PlanResult | undefined; stage: number; week: number; animate: boolean
}) {
  const contrast = result.candidates.find((item) => item.plan.id !== choice?.plan.id &&
    item.guardrails.some((gate) => gate.status === 'fail')) ??
    result.candidates.find((item) => item.plan.id !== choice?.plan.id)
  const plans = [result.baseline, ...(choice ? [choice] : []), ...(contrast ? [contrast] : [])]
  const preferredScenarios = choice?.scenarios ?? result.baseline.scenarios
  const shock = preferredScenarios.filter((item) => item.name !== 'normal').sort((left, right) =>
    left.target_fraction - right.target_fraction || right.outcome.pending - left.outcome.pending)[0]
  const normal = preferredScenarios.find((item) => item.name === 'normal') ?? preferredScenarios[0]
  const scenario = (stage >= 4 ? shock : undefined) ?? normal
  const opening = openingQueue(result)
  const horizon = Math.max(result.target.horizon_weeks, 1)
  const largest = Math.max(1, opening ?? 0, ...plans.flatMap((plan) => plan.scenarios.flatMap((sample) =>
    [sample.outcome.pending, ...(sample.queue ?? []).map((point) => point.pending)])))
  const excluded = result.rejected[0]
  const branching = stage === 2 && animate

  return <section className="lab-worlds" aria-label="Compared futures" aria-hidden={stage < 2}>
    <div className="world-origin">
      <span className="world-origin-node"><GitFork size={16} /></span>
      <span>Shared opening queue{opening !== null && <strong> {number.format(opening)} referrals</strong>}</span>
    </div>
    <BranchPaths key={branching ? 'branching' : 'steady'} plans={plans} burst={branching} />
    <div className="world-grid" style={{ '--world-count': plans.length } as CSSProperties}>
      {plans.map((plan, index) => {
        const snapshot = plan.scenarios.find((item) => item.name === scenario?.name)
        const trajectory = snapshot?.queue ?? []
        const endWeek = trajectory.at(-1)?.week ?? horizon
        const atWeek = stage <= 2 ? 0 : stage === 3 && trajectory.length > 0 ? Math.min(week, endWeek) : endWeek
        const time = trajectory.find((point) => point.week === atWeek)
        const pending = stage <= 2 ? opening : time?.pending ?? snapshot?.outcome.pending ?? null
        const completion = stage >= 4 ? snapshot?.outcome.completion_rate ?? null : null
        const grew = !!shock && stage >= 4 && opening !== null && pending !== null && pending > opening
        const fragile = !!shock && stage >= 4 && plan.guardrails.some((gate) => gate.name === 'Resilience' && gate.status === 'fail')
        const failed = plan.guardrails.find((gate) => gate.status === 'fail')
        const target = plan === choice
        return <article key={plan.plan.id} className={'lab-world world-' + index + (grew ? ' is-congested' : fragile ? ' is-fragile' : '')}
          data-target={target || undefined} data-screened={(index === 0 || !!failed) && !target || undefined}
          style={{ '--fork-shift': ((plans.length - 1) / 2 - index) * 104 + '%', '--fork-delay': index * 75 + 'ms' } as CSSProperties}>
          <header className="world-header">
            <span className="world-type">
              {target && stage >= 5 ? (plan.eligible ? 'Qualified after validation' : 'Closest tested option') :
                index === 0 ? 'No-action baseline' : 'Tested intervention'}
            </span>
            <h4 data-decision-title={target && stage === LAST_STAGE || undefined}>{plan.plan.label}</h4>
          </header>
          <WorldPopulation share={(pending ?? 0) / largest} completion={completion} animate={animate && stage >= 2} />
          <QueueLine points={trajectory.filter((point) => point.week <= atWeek)} max={largest} horizon={horizon} />
          {pending !== null ? <div className="world-reading"><b>{number.format(pending)}</b>
            <small>{atWeek ? 'pending · week ' + atWeek : 'pending · opening'}</small></div> :
            <p className="world-reading"><small>Queue data unavailable</small></p>}
          {stage === 4 && snapshot && <div className="world-outcome">
            <span>{number.format(snapshot.outcome.completion_rate)}% completed</span>
            <span className={grew || fragile ? 'world-pressure' : ''}>{grew ? 'Queue grew since opening' :
              'Guarded target ' + number.format(snapshot.target_fraction * 100) + '%'}</span>
            {fragile && <span className="world-pressure">Resilience check failed</span>}
          </div>}
          {stage >= 5 && failed && <div className="world-screening">
            <b>{failed.name} check failed</b><p>{failed.explanation}</p>
          </div>}
          {stage >= 5 && target && plan.eligible && <div className="world-screening is-cleared">
            <Check size={15} /><span>Operational checks and independent validation passed.</span>
          </div>}
          {stage === LAST_STAGE && target && !plan.eligible && !failed && <div className="world-screening">
            Further evidence or a revised goal is needed.
          </div>}
        </article>
      })}
    </div>
    {stage === 4 && <div className="shock-banner">
      <CircleAlert size={15} /><span>{shock ? shock.label : 'Reference scenario'} · scenario-specific queue outcomes</span>
    </div>}
    {stage === 5 && excluded && <div className="screening-exclusion">
      <CircleAlert size={17} /><div><b>Excluded before simulation</b><span>{excluded.plan.label} · {excluded.reasons[0]}</span></div>
    </div>}
    <p className="world-caption">{stage === 2 ? 'Each future starts with the same pending referrals.' : stage === 3 ?
      'Waiting density follows the weekly queue on a shared scale.' : stage === 4 ?
      'Completion shares and queue counts show the end of the modeled horizon.' : ''}</p>
  </section>
}

const STAGE_SUMMARIES = [
  'The university starts with one shared queue.',
  'Referrals move toward intake and the waiting pool.',
  'The same opening queue branches into paired futures.',
  'Each world advances through the same modeled weeks.',
  'The modeled shock changes the pressure on each future.',
  'Guardrails screen the tested interventions.',
  'Review the modeled decision.',
]
type PlaybackMode = 'playing' | 'paused' | 'manual'

function ResultPlayback({ result, departments, autoPlay, active, goalLabel, presentationAction, onReview }: {
  result: Simulation; departments: Department[]; autoPlay: boolean; active: boolean; goalLabel?: string; presentationAction: ReactNode
  onReview: (view: ReviewView, planId: string | null, sourceTitle?: HTMLElement | null) => void
}) {
  const [motionReduced, setMotionReduced] = useState(reduceMotion)
  const [stage, setStage] = useState(() => autoPlay && !reduceMotion() ? 0 : LAST_STAGE)
  const [mode, setMode] = useState<PlaybackMode>(autoPlay && !motionReduced ? 'playing' : 'manual')
  const [week, setWeek] = useState(0)
  const [run, setRun] = useState(0)
  const scene = useRef<HTMLDivElement>(null)
  const elapsed = useRef(0)
  const started = useRef(0)
  const choice = preferredPlan(result)
  const opening = openingQueue(result)
  const horizon = Math.max(result.target.horizon_weeks, 1)
  const hasShock = (choice?.scenarios ?? result.baseline.scenarios).some(({ name }) => name !== 'normal')
  const animate = !motionReduced && (mode === 'playing' || mode === 'paused')

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handle = () => {
      setMotionReduced(query.matches)
      if (query.matches) { setMode('manual'); setWeek(horizon) }
    }
    query.addEventListener('change', handle)
    return () => query.removeEventListener('change', handle)
  }, [horizon])

  useEffect(() => {
    if (mode !== 'playing' || stage >= LAST_STAGE) return
    if (!active) {
      elapsed.current = Math.max(0, performance.now() - started.current)
      setMode('paused')
      return
    }
    const duration = STAGE_MS[stage]
    const interval = (STAGE_MS[3] - 460) / horizon
    started.current = performance.now() - elapsed.current
    let timer: ReturnType<typeof setTimeout>
    const advance = () => {
      const time = performance.now() - started.current
      if (time >= duration) {
        elapsed.current = 0
        setStage(stage + 1)
        if (stage === LAST_STAGE - 1) setMode('manual')
        return
      }
      const currentWeek = Math.min(horizon, Math.floor(time / interval))
      if (stage === 3) setWeek(currentWeek)
      const next = stage === 3 && currentWeek < horizon ? Math.min(duration, (currentWeek + 1) * interval) : duration
      timer = setTimeout(advance, Math.max(1, next - time))
    }
    advance()
    return () => clearTimeout(timer)
  }, [active, stage, mode, run, horizon])

  useLayoutEffect(() => {
    const pause = mode === 'paused'
    for (const svg of scene.current?.querySelectorAll<SVGSVGElement>('svg[data-motion]') ?? []) {
      if (pause) svg.pauseAnimations()
      else if (svg.animationsPaused()) svg.unpauseAnimations()
    }
    for (const animation of scene.current?.getAnimations({ subtree: true }) ?? []) {
      if (pause) animation.pause()
      else if (animation.playState === 'paused') animation.play()
    }
  }, [mode, stage])

  function show(index: number) {
    elapsed.current = 0
    setMode('manual')
    setWeek(horizon)
    setStage(index)
  }

  function replay() {
    elapsed.current = 0
    setStage(0)
    setWeek(0)
    setMode(motionReduced ? 'manual' : 'playing')
    setRun((value) => value + 1)
  }

  function togglePlayback() {
    if (mode === 'playing') {
      elapsed.current = Math.max(0, performance.now() - started.current)
      setMode('paused')
    } else {
      if (mode === 'manual' && stage === 3) setWeek(0)
      setMode('playing')
    }
  }

  return <>
    <header className="lab-heading">
      <div><p className="lab-kicker"><BrandMark size={21} /> Simulation playback</p><h2>Parallel Futures Lab</h2>
        {goalLabel && <p className="lab-goal">{goalLabel}</p>}</div>
      <div className="lab-actions">
        {presentationAction}
        {!motionReduced && stage < LAST_STAGE && <button className="lab-button" type="button" onClick={togglePlayback}>
          {mode === 'playing' ? <Pause size={15} /> : <Play size={15} />}
          {mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Play from here'}
        </button>}
        <button className="lab-button" type="button" onClick={replay}><RotateCcw size={15} /> Replay</button>
        {stage < LAST_STAGE && <button className="lab-button" type="button" onClick={() => show(LAST_STAGE)}>
          <SkipForward size={16} /> Skip animation
        </button>}
      </div>
    </header>

    <div className="lab-scene shared-canvas" ref={scene} data-stage={stage + 1} data-shock={hasShock || undefined}>
      <div className="campus-layer" aria-hidden={stage >= 2}>
        <div className="campus-register">
          <span><Network size={16} /> {departments.length} referral sources</span>
          {opening !== null && <span>Opening queue <strong>{number.format(opening)} referrals</strong></span>}
        </div>
        <Campus key={run} departments={departments} populated={stage === 1 || stage === 2} animate={animate}
          assembling={stage === 0 && animate} />
      </div>
      <Worlds result={result} choice={choice} stage={stage} week={week} animate={animate} />
    </div>
    <div className="lab-playback-controls">
      <div className="lab-scene-caption">
        <div><strong role="status">{stage === LAST_STAGE ? (choice?.eligible ? 'Qualifying modeled intervention' : 'No plan qualified for approval') :
          stage === 4 && !hasShock ? 'The reference scenario reaches the end of the horizon.' : STAGE_SUMMARIES[stage]}</strong>
          <small>Representative student particles · modeled queue outcomes</small></div>
        {stage === LAST_STAGE && <div className="verdict-actions">
          {choice && <button className="lab-button" onClick={() => onReview('crash', choice.plan.id)}>Check longer waits <ArrowDownRight size={16} /></button>}
          <button className="lab-button filled" onClick={() =>
            onReview('brief', choice?.plan.id ?? null, scene.current?.querySelector('[data-decision-title]'))}>
            Review decision brief <ArrowRight size={16} />
          </button>
        </div>}
      </div>
      <nav className="lab-stages" aria-label="Playback stages">
        {STAGES.map((label, index) => <button type="button" key={label} aria-current={index === stage ? 'step' : undefined}
          className={index < stage ? 'completed' : ''} onClick={() => show(index)}>
          <span className="stage-dot" />{label}
        </button>)}
      </nav>
    </div>
    <div className="lab-foot">
      <span>{result.run_meta.status === 'partial' ? 'Partial model run' : 'Completed model run'}</span>
      <span>{number.format(result.run_meta.actual_runs)} plan–future runs · {number.format(result.run_meta.futures)} sampled futures</span>
    </div>
  </>
}

export function LabPlayback({ initialPlan, guided, departments, result, job, busy, goalLabel, onCancelRun, cancelPending, active, autoPlay, onReview, onFeaturePlan }: {
  initialPlan?: string; guided: boolean; departments: Department[]; result: Simulation | null; job: Job | null; busy: boolean; active: boolean; autoPlay: boolean
  goalLabel?: string; onCancelRun?: () => void; cancelPending: boolean
  onReview: (view: ReviewView, transfer: ReviewTransfer) => void
  onFeaturePlan: (planId: string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const displayButton = useRef<HTMLButtonElement>(null)
  const viewButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const finished = result?.run_meta.mode === 'parallel' ? result : null
  const running = job?.status === 'queued' || job?.status === 'running'
  const [canDraw] = useState(() => !!document.createElement('canvas').getContext('2d'))
  const [classic, setClassic] = useState(() => new URLSearchParams(location.search).get('lab') === 'classic')
  const switchedRun = useRef<string | undefined>(undefined)
  const useCampus = canDraw && !classic
  const Playback = useCampus ? CampusPlayback : ResultPlayback

  function showPresentation(next: boolean, restoreFocus = true) {
    const element = dialog.current
    if (!element) return
    element.close()
    if (next) element.showModal()
    else element.show()
    setExpanded(next)
    if (restoreFocus) displayButton.current?.focus({ preventScroll: true })
  }

  function resizePresentation() {
    const panel = dialog.current?.querySelector<HTMLElement>('[data-model-focus]') ?? null
    shareLayout('model-dialog', panel, () => {
      flushSync(() => showPresentation(!expanded))
      return panel
    })
  }

  const presentationAction = <>
    {canDraw && !expanded && <button className="lab-button" type="button" ref={viewButton} onClick={() => {
      switchedRun.current = finished?.id
      setClassic(!classic)
      requestAnimationFrame(() => viewButton.current?.focus({ preventScroll: true }))
    }}>{classic ? 'Campus view' : 'Classic view'}</button>}
    <button className="lab-button" type="button" ref={displayButton}
    aria-haspopup={expanded ? undefined : 'dialog'} onClick={resizePresentation}>
    {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />} {expanded ? 'Collapse lab' : 'Expand lab'}
    </button>
  </>

  return <dialog ref={dialog} open className="lab-presentation" aria-label={expanded ? 'Expanded Parallel Futures lab' : undefined}
    role={expanded ? undefined : 'presentation'} onCancel={(event) => { event.preventDefault(); showPresentation(false) }}>
    <section className="lab-panel" data-model-focus tabIndex={-1} aria-label="Parallel Futures laboratory">
      {finished ? <Playback key={finished.id} result={finished} departments={departments} active={active}
        initialPlan={initialPlan} guided={guided} autoPlay={autoPlay && switchedRun.current !== finished.id} goalLabel={goalLabel}
        presentationAction={presentationAction} onFeaturePlan={onFeaturePlan} onReview={(view, planId, sourceTitle = null) => onReview(view, {
          planId, sourceTitle,
          sourceModel: dialog.current?.querySelector<HTMLElement>('.campus-playback[data-act="Decide"]:not([data-inspecting]) [data-model-plate]') ?? null,
          closeLab: () => { if (expanded) showPresentation(false, false) },
        })} /> : <>
        <div className="lab-heading">
          <div><p className="lab-kicker"><span data-model-mark><BrandMark size={21} /></span> University model</p>
            <h2>Parallel Futures Lab</h2>{goalLabel && <p className="lab-goal">{goalLabel}</p>}</div>
          <div className="lab-actions">
            <span className="lab-ready" role="status"><i /> {running ? 'Testing plans now' : busy ? 'Preparing the test' :
              job?.result_id ? 'Loading test results' : 'Ready to test plans'}</span>
            {onCancelRun && <button className="lab-button" type="button" disabled={cancelPending} onClick={onCancelRun}>
              {cancelPending ? 'Cancellation requested' : 'Cancel run'}</button>}
            {presentationAction}
          </div>
        </div>
        {useCampus ? <CampusStandby departments={departments} /> : <div className="lab-scene lab-standby">
          <Campus departments={departments} populated={false} animate={false} />
        </div>}
        <div className="lab-scene-caption">
          <strong>Every plan starts with the same waiting list.</strong>
          <small>{running ? 'You’ll see the results when the tests finish.' : 'Compare staffing, intake and appointment changes with keeping the current service.'}</small>
        </div>
        {running && job && <div className="lab-computation">
          <progress value={job.processed} max={job.total_planned} aria-label="Actual simulation work completed" />
          <span>{number.format(job.processed)} of {number.format(job.total_planned)} plan–future runs complete</span>
        </div>}
        {!running && !busy && <div className="lab-foot">
          <span><Play size={13} /> Explore possible futures to see how waits might change</span>
        </div>}
      </>}
    </section>
  </dialog>
}
