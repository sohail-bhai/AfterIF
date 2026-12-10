import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownRight, ArrowRight, Check, CircleAlert, FlaskConical, GitFork, Maximize2, Minimize2, Play, RotateCcw, SkipForward } from 'lucide-react'
import { number } from '../api'
import type { Department, Job, PlanResult, Simulation } from '../types'
import { Campus, WorldPopulation } from './LabPopulation'

const STAGES = ['Initialize', 'Populate', 'Branch', 'Simulate', 'Stress-test', 'Screen', 'Decide']
const STAGE_MS = [1250, 2000, 1800, 3550, 2450, 1750]
const LAST_STAGE = STAGES.length - 1

export function preferredPlan(result: Simulation) {
  return result.candidates.find((item) => item.plan.id === (result.qualifying_plan_id ?? result.closest_plan_id)) ??
    result.candidates[0]
}

function QueueLine({ values, max }: { values: number[]; max: number }) {
  const points = values.map((value, index) => (3 + index * 154 / Math.max(1, values.length - 1)) + ',' +
    (42 - (value / Math.max(1, max)) * 36)).join(' ')
  return <svg className="world-line" viewBox="0 0 160 45" aria-hidden="true" preserveAspectRatio="none">
    <path d="M3 42H157 M3 25H157 M3 8H157" className="world-line-grid" />
    {values.length > 0 && <polyline points={points} className="world-line-path" />}
  </svg>
}

function BranchPaths({ plans, burst }: { plans: PlanResult[]; burst: boolean }) {
  return <svg className="world-branches" viewBox="0 0 780 48" preserveAspectRatio="none" aria-hidden="true">
    {plans.map(({ plan }, index) => {
      const x = (index + .5) * 780 / plans.length
      const path = 'M390 2 C390 23 ' + x + ' 12 ' + x + ' 47'
      return <g key={plan.id}>
        <path d={path} />
        {burst && Array.from({ length: 4 }, (_, dot) => <circle key={dot} r="2.8" className="branch-particle">
          <animateMotion path={path} begin={(dot * .16 + index * .04) + 's'} dur=".78s" fill="freeze" />
        </circle>)}
      </g>
    })}
  </svg>
}

function Worlds({ result, choice, stage, week, playing }: {
  result: Simulation; choice: PlanResult | undefined; stage: number; week: number; playing: boolean
}) {
  const contrast = result.candidates.find((item) => item.plan.id !== choice?.plan.id &&
    item.guardrails.some((gate) => gate.status === 'fail')) ??
    result.candidates.find((item) => item.plan.id !== choice?.plan.id)
  const plans = [result.baseline, ...(choice ? [choice] : []), ...(contrast ? [contrast] : [])]
  const preferredScenarios = choice?.scenarios ?? result.baseline.scenarios
  const stress = preferredScenarios.filter((item) => item.name !== 'normal').sort((left, right) =>
    left.target_fraction - right.target_fraction || right.outcome.pending - left.outcome.pending)[0]
  const normal = preferredScenarios.find((item) => item.name === 'normal') ?? preferredScenarios[0]
  const scenario = (stage === 4 ? stress : undefined) ?? normal
  const opening = result.run_meta.opening_pending ?? result.baseline.scenarios[0]?.queue?.[0]?.pending ?? null
  const largest = Math.max(1, opening ?? 0, ...plans.flatMap((plan) => plan.scenarios.flatMap((sample) =>
    [sample.outcome.pending, ...(sample.queue ?? []).map((point) => point.pending)])))

  return <div className={'lab-worlds phase-' + stage} aria-label="Compared futures">
    {stage === 4 ? <div className="world-origin shock-banner">
      <CircleAlert size={17} /> {stress ? stress.label : 'Reference scenario'} · scenario-specific queue outcomes
    </div> : <div className="world-origin"><GitFork size={16} /> Shared opening queue
      {opening !== null && <strong>{number.format(opening)} referrals</strong>}</div>}
    <BranchPaths plans={plans} burst={stage === 2 && playing} />
    <div className="world-grid" style={{ gridTemplateColumns: 'repeat(' + plans.length + ', minmax(0, 1fr))' }}>
      {plans.map((plan, index) => {
        const snapshot = plan.scenarios.find((item) => item.name === scenario?.name)
        const trajectory = snapshot?.queue ?? []
        const endWeek = trajectory.at(-1)?.week ?? result.target.horizon_weeks
        const atWeek = stage === 2 ? 0 : stage === 3 && playing && trajectory.length > 0 ? Math.min(week, endWeek) : endWeek
        const time = trajectory.find((point) => point.week === atWeek)
        const pending = stage === 2 ? opening : time?.pending ?? snapshot?.outcome.pending ?? null
        const readings = trajectory.filter((point) => point.week <= atWeek).map((point) => point.pending)
        const completion = stage === 4 ? snapshot?.outcome.completion_rate ?? null : null
        const grew = stage === 4 && opening !== null && pending !== null && pending > opening
        const fragile = stage === 4 && plan.guardrails.some((gate) => gate.name === 'Resilience' && gate.status === 'fail')
        return <article key={plan.plan.id} className={'lab-world world-' + index + (grew ? ' is-congested' : fragile ? ' is-fragile' : '')}>
          <span className="world-type">{index === 0 ? 'No-action baseline' : 'Tested intervention'}</span>
          <h4>{plan.plan.label}</h4>
          <WorldPopulation share={(pending ?? 0) / largest} completion={completion} animate={playing} />
          {stage > 2 && <QueueLine values={readings} max={largest} />}
          {pending !== null ? <div className="world-reading"><b>{number.format(pending)}</b>
            <small>{atWeek ? 'pending · week ' + atWeek : 'pending · opening'}</small></div> :
            <p className="world-reading"><small>Queue data unavailable</small></p>}
          {stage === 4 && snapshot && <div className="world-outcome">
            <span>{number.format(snapshot.outcome.completion_rate)}% completed</span>
            <span className={grew || fragile ? 'world-pressure' : ''}>{grew ? 'Queue grew since opening' :
              'Guarded target ' + number.format(snapshot.target_fraction * 100) + '%'}</span>
            {fragile && <span className="world-pressure">Resilience check failed</span>}
          </div>}
        </article>
      })}
    </div>
    <p className="world-caption">{stage === 2 ? 'The same opening population is copied into each future.' : stage === 3 ?
      'Waiting density follows the weekly pending count on a shared scale.' : 'Horizon completion is shown beside the final waiting queue.'}</p>
  </div>
}

function Screening({ result, choice }: { result: Simulation; choice: PlanResult | undefined }) {
  const flagged = result.candidates.find((plan) => plan.guardrails.some((gate) => gate.status === 'fail'))
  const gate = flagged?.guardrails.find((item) => item.status === 'fail')
  const excluded = result.rejected[0]
  return <div className="screening-list">
    {excluded && <div className="screening-item dropped">
      <CircleAlert size={20} />
      <div><small>Excluded before simulation</small><strong>{excluded.plan.label}</strong><p>{excluded.reasons[0]}</p></div>
    </div>}
    {flagged && gate && <div className="screening-item flagged">
      <CircleAlert size={20} />
      <div><small>{gate.name} check failed</small><strong>{flagged.plan.label}</strong><p>{gate.explanation}</p></div>
    </div>}
    {choice && <div className={'screening-item' + (choice.eligible ? ' retained' : '')}>
      {choice.eligible ? <Check size={20} /> : <GitFork size={20} />}
      <div><small>{choice.eligible ? 'Qualified after validation' : 'Closest tested option'}</small>
        <strong>{choice.plan.label}</strong>
        <p>{choice.eligible ? 'Operational checks and the independent seed check passed.' : 'Further evidence or a revised goal is needed.'}</p></div>
    </div>}
    {!excluded && !flagged && !choice && <p>No intervention was available within these constraints.</p>}
  </div>
}

const HEADLINES = [
  'One university. A shared queue.',
  'Each referral follows a journey.',
  'The same starting point branches.',
  'Follow the queue through time.',
  'See what changes under pressure.',
  'Screen out fragile options.',
  'Bring the decision into focus.',
]

function reduceMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function ResultPlayback({ result, departments, autoPlay, presentationAction, onCrashTest, onBrief }: {
  result: Simulation; departments: Department[]; autoPlay: boolean; presentationAction: ReactNode
  onCrashTest: () => void; onBrief: () => void
}) {
  const [motionReduced, setMotionReduced] = useState(reduceMotion)
  const [stage, setStage] = useState(() => autoPlay && !reduceMotion() ? 0 : LAST_STAGE)
  const [playing, setPlaying] = useState(autoPlay && !motionReduced)
  const [week, setWeek] = useState(0)
  const choice = preferredPlan(result)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handle = () => {
      setMotionReduced(query.matches)
      if (query.matches) { setPlaying(false); setStage(LAST_STAGE) }
    }
    query.addEventListener('change', handle)
    return () => query.removeEventListener('change', handle)
  }, [])

  useEffect(() => {
    if (!playing || stage >= LAST_STAGE) return
    const next = setTimeout(() => {
      if (stage === 2) setWeek(0)
      if (stage === LAST_STAGE - 1) setPlaying(false)
      setStage(stage + 1)
    }, STAGE_MS[stage])
    const ticks = stage === 3 ? setInterval(() => setWeek((value) => value + 1),
      (STAGE_MS[3] - 650) / Math.max(result.target.horizon_weeks, 1)) : undefined
    return () => { clearTimeout(next); clearInterval(ticks) }
  }, [playing, result.target.horizon_weeks, stage])

  function show(index: number) {
    setPlaying(false)
    setStage(index)
  }

  return <>
    <div className="lab-heading">
      <div><p className="lab-kicker"><FlaskConical size={15} /> Simulation playback</p><h2>Parallel Futures Lab</h2></div>
      <div className="lab-actions">
        {presentationAction}
        <button className="lab-button" type="button" onClick={() => { setWeek(0); setStage(0); setPlaying(!motionReduced) }}>
          <RotateCcw size={15} /> Replay
        </button>
        {stage < LAST_STAGE && <button className="lab-button" type="button" onClick={() => show(LAST_STAGE)}>
          <SkipForward size={16} /> Skip animation
        </button>}
      </div>
    </div>
    <div className="lab-scene" data-stage={stage + 1}>
      {stage < 2 ? <Campus departments={departments} populated={stage === 1} animate={playing && !motionReduced} /> :
        stage < 5 ? <Worlds result={result} choice={choice} stage={stage} week={week} playing={playing} /> :
          stage === 5 ? <Screening result={result} choice={choice} /> :
            <div className="lab-verdict">
              <span className="verdict-emblem">{choice?.eligible ? <Check size={31} /> : <GitFork size={30} />}</span>
              <span className="lab-kicker">{choice?.eligible ? 'Qualified modeled plan' : 'Goal review'}</span>
              <h3>{choice?.eligible ? choice.plan.label : 'No plan qualified for approval'}</h3>
              <div className="verdict-actions">
                {choice && <button className="lab-button" onClick={onCrashTest}>Open CrashTest <ArrowDownRight size={16} /></button>}
                <button className="lab-button filled" onClick={onBrief}>Review decision brief <ArrowRight size={17} /></button>
              </div>
            </div>}
    </div>
    <div className="lab-scene-caption">
      <strong role="status">{HEADLINES[stage]}</strong>
      <small>Representative student particles · modeled queue outcomes</small>
    </div>
    <nav className="lab-stages" aria-label="Playback stages">
      {STAGES.map((label, index) => <button type="button" key={label} aria-current={index === stage ? 'step' : undefined}
        className={index < stage ? 'completed' : ''} onClick={() => show(index)}>
        <span className="stage-dot" />{label}
      </button>)}
    </nav>
    <div className="lab-foot">
      <span>{result.run_meta.status === 'partial' ? 'Partial run' : 'Completed model run'}</span>
      <span>{number.format(result.run_meta.actual_runs)} plan–future runs · {number.format(result.run_meta.futures)} sampled futures</span>
    </div>
  </>
}

export function LabPlayback({ departments, result, job, busy, autoPlay, onCrashTest, onBrief }: {
  departments: Department[]; result: Simulation | null; job: Job | null; busy: boolean; autoPlay: boolean
  onCrashTest: () => void; onBrief: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const displayButton = useRef<HTMLButtonElement>(null)
  const [expanded, setExpanded] = useState(false)
  const finished = result?.run_meta.mode === 'parallel' ? result : null
  const running = job?.status === 'queued' || job?.status === 'running'

  function showPresentation(next: boolean, restoreFocus = true) {
    const element = dialog.current
    if (!element) return
    element.close()
    if (next) element.showModal()
    else element.show()
    setExpanded(next)
    if (restoreFocus) displayButton.current?.focus({ preventScroll: true })
  }

  function showReview(action: () => void) {
    if (expanded) showPresentation(false, false)
    action()
  }

  const presentationAction = <button className="lab-button" type="button" ref={displayButton}
    aria-haspopup={expanded ? undefined : 'dialog'} onClick={() => showPresentation(!expanded)}>
    {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />} {expanded ? 'Exit presentation' : 'Expand lab'}
  </button>

  return <dialog ref={dialog} open className="lab-presentation" aria-label={expanded ? 'Parallel Futures presentation' : undefined}
    role={expanded ? undefined : 'presentation'} onCancel={(event) => { event.preventDefault(); showPresentation(false) }}>
    <section className="lab-panel" aria-label="Parallel Futures laboratory">
      {finished ? <ResultPlayback key={finished.id} result={finished} departments={departments} autoPlay={autoPlay}
        presentationAction={presentationAction} onCrashTest={() => showReview(onCrashTest)} onBrief={() => showReview(onBrief)} /> : <>
        <div className="lab-heading">
          <div><p className="lab-kicker"><FlaskConical size={15} /> Alderbridge University</p><h2>Parallel Futures Lab</h2></div>
          <div className="lab-actions">
            <span className="lab-ready"><i /> {running ? 'Computing futures' : busy ? 'Preparing run' : 'Ready to explore'}</span>
            {presentationAction}
          </div>
        </div>
        <div className="lab-scene">
          <Campus departments={departments} populated={false} animate={false} />
        </div>
        <div className="lab-scene-caption">
          <strong>{departments.length} referral sources. One shared care pathway.</strong>
          <small>{running ? 'Playback begins when the model returns its results.' : 'Synthetic service map · routine first appointments'}</small>
        </div>
        {running && job && <div className="lab-computation">
          <progress value={job.processed} max={job.total_planned} aria-label="Actual simulation work completed" />
          <span>{number.format(job.processed)} of {number.format(job.total_planned)} runs complete</span>
        </div>}
        {!running && !busy && <div className="lab-foot">
          <span><Play size={13} /> Explore Futures to replay a model run</span><span>Normal and stress scenarios</span>
        </div>}
      </>}
    </section>
  </dialog>
}
