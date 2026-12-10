import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowRight, Check, CircleAlert, FlaskConical, GitFork, Play, RotateCcw, SkipForward } from 'lucide-react'
import { number } from '../api'
import type { Department, Job, PlanResult, Simulation } from '../types'

const STAGES = ['Initialize', 'Populate', 'Branch', 'Simulate', 'Stress-test', 'Screen', 'Decide']
const STAGE_MS = [1400, 1500, 1400, 3000, 1800, 1650]
const LAST_STAGE = STAGES.length - 1

export function preferredPlan(result: Simulation) {
  return result.candidates.find((item) => item.plan.id === (result.qualifying_plan_id ?? result.closest_plan_id)) ??
    result.candidates[0]
}

function Campus({ departments, agents, animate }: { departments: Department[]; agents: boolean; animate: boolean }) {
  const nodes = departments.map((department, index) => {
    const angle = index * Math.PI * 2 / departments.length - Math.PI / 2
    const x = 350 + Math.cos(angle) * 251
    const y = 162 + Math.sin(angle) * 112
    const label = department.name.replace(' Advising', '').replace(' Student Support', '')
    return { id: department.id, name: department.name, label, x, y,
      path: 'M ' + x + ' ' + y + ' Q 215 ' + y + ' 224 161 L 344 161 L 483 161' }
  })
  return (
    <svg className="campus-map" viewBox="0 0 700 332" role="img" aria-label="Twelve source departments feed one shared routine appointment queue">
      <ellipse cx="350" cy="162" rx="275" ry="131" className="campus-orbit" />
      <ellipse cx="350" cy="162" rx="211" ry="94" className="campus-orbit inner" />
      {nodes.map((node) => <path key={node.id} d={node.path} className="campus-route" />)}
      <path d="M251 161 H454" className="campus-spine" />
      {nodes.map(({ id, name, label, x, y }) => <g key={id}>
        <title>{name}</title>
        <circle cx={x} cy={y} r={11} className="campus-node-ring" />
        <circle cx={x} cy={y} r={4} className="campus-node" />
        <text x={x} y={y < 160 ? y - 18 : y + 22} textAnchor="middle" className="campus-label">{label}</text>
      </g>)}
      {[{ x: 220, title: 'Intake', icon: 'M-6 -3 H6 M-6 2 H6 M-6 7 H2' },
        { x: 350, title: 'Waiting', icon: 'M0 -6 V1 L4 4 M0 -9 A10 10 0 1 0 0 11 A10 10 0 1 0 0 -9' },
        { x: 480, title: 'First appointment', icon: 'M-7 1 L-2 6 L7 -4' }].map(({ x, title, icon }) => <g key={title} transform={'translate(' + x + ' 161)'}>
          <rect x={-24} y={-23} width={48} height={46} rx={13} className="campus-core" />
          <path d={icon} className="campus-icon" />
          <text y={39} textAnchor="middle" className="campus-core-label">{title}</text>
        </g>)}
      {agents && nodes.filter((_, index) => index % 2 === 0).slice(0, 6).map((node, index) => (
        <circle key={node.id} r={4.5} cx={animate ? 0 : (node.x * .65 + 224 * .35)}
          cy={animate ? 0 : (node.y * .65 + 161 * .35)} className="campus-agent">
          {animate && <animateMotion begin={(-index * .38) + 's'} dur={(2.6 + index * .12) + 's'} repeatCount="indefinite" path={node.path} />}
        </circle>
      ))}
    </svg>
  )
}

function QueueLine({ values, max }: { values: number[]; max: number }) {
  const points = values.map((value, index) => (3 + index * 154 / Math.max(1, values.length - 1)) + ',' +
    (42 - (value / Math.max(1, max)) * 36)).join(' ')
  return <svg className="world-line" viewBox="0 0 160 45" aria-hidden="true" preserveAspectRatio="none">
    <path d="M3 42H157 M3 25H157 M3 8H157" className="world-line-grid" />
    {values.length > 0 && <polyline points={points} className="world-line-path" />}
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
  const largest = Math.max(1, ...plans.flatMap((plan) =>
    plan.scenarios.find((item) => item.name === scenario.name)?.queue?.map((point) => point.pending) ?? []),
  )
  return <div className={'lab-worlds phase-' + stage} aria-label="Compared futures">
    <div className="world-origin"><GitFork size={15} /> Shared opening queue
      {result.run_meta.opening_pending != null && <strong>{number.format(result.run_meta.opening_pending)} referrals</strong>}
    </div>
    <svg className="world-branches" viewBox="0 0 600 32" preserveAspectRatio="none" aria-hidden="true">
      {plans.map((plan, index) => <path key={plan.plan.id}
        d={'M300 1 C300 18 ' + ((index + .5) * 600 / plans.length) + ' 15 ' + ((index + .5) * 600 / plans.length) + ' 32'} />)}
    </svg>
    <div className="world-grid" style={{ gridTemplateColumns: 'repeat(' + plans.length + ', minmax(0, 1fr))' }}>
      {plans.map((plan, index) => {
        const snapshot = plan.scenarios.find((item) => item.name === scenario.name) ?? plan.scenarios[0]
        const trajectory = snapshot.queue ?? []
        const endWeek = (trajectory.at(-1)?.week ?? result.target.horizon_weeks)
        const atWeek = stage === 3 && playing ? Math.min(week, endWeek) : endWeek
        const time = trajectory.find((point) => point.week === atWeek)
        const pending = time?.pending ?? snapshot.outcome.pending
        const readings = trajectory.slice(0, atWeek + 1).map((point) => point.pending)
        return <article key={plan.plan.id} className={'lab-world world-' + index}>
          <span className="world-type">{index === 0 ? 'Reference' : plan.eligible ? 'Qualified plan' : 'Tested option'}</span>
          <h4>{plan.plan.label}</h4>
          {stage === 2 ? <div className="world-fork-detail">{index === 0 ? 'Existing schedule' : 'Bounded intervention'}</div> :
            <>
              <div className={'world-flow' + (stage === 3 && playing ? ' flow-moving' : '')} aria-hidden="true">
                <i /><i /><i /><i />
                <span className="world-agent" /><span className="world-agent second" />
              </div>
              <QueueLine values={readings} max={largest} />
              <div className="world-reading"><b>{number.format(pending)}</b><small>{atWeek ? 'pending · week ' + atWeek : 'pending · opening'}</small></div>
            </>}
        </article>
      })}
    </div>
    {stage === 3 && <p className="world-caption">Referral → Intake → Waiting → First appointment</p>}
    {stage === 4 && <p className="world-caption"><CircleAlert size={14} /> {stress ? stress.label : 'Reference scenario'} · scenario-specific queue outcomes</p>}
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

function ResultPlayback({ result, departments, autoPlay, onCrashTest, onBrief }: {
  result: Simulation; departments: Department[]; autoPlay: boolean; onCrashTest: () => void; onBrief: () => void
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
      2500 / Math.max(result.target.horizon_weeks, 1)) : undefined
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
        <button className="lab-button" type="button" onClick={() => { setWeek(0); setStage(0); setPlaying(!motionReduced) }}>
          <RotateCcw size={15} /> Replay
        </button>
        {stage < LAST_STAGE && <button className="lab-button" type="button" onClick={() => show(LAST_STAGE)}>
          <SkipForward size={16} /> Skip animation
        </button>}
      </div>
    </div>
    <div className="lab-scene" data-stage={stage + 1}>
      {stage < 2 ? <Campus departments={departments} agents={stage === 1} animate={playing && !motionReduced} /> :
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
      <small>Representative agent motion · computed queue outcomes</small>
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
  const finished = result?.run_meta.mode === 'parallel' ? result : null
  const running = job?.status === 'queued' || job?.status === 'running'
  return <section className="lab-panel" aria-label="Parallel Futures laboratory">
    {finished ? <ResultPlayback key={finished.id} result={finished} departments={departments} autoPlay={autoPlay}
      onCrashTest={onCrashTest} onBrief={onBrief} /> : <>
      <div className="lab-heading">
        <div><p className="lab-kicker"><FlaskConical size={15} /> Alderbridge University</p><h2>Parallel Futures Lab</h2></div>
        <span className="lab-ready"><i /> {running ? 'Computing futures' : busy ? 'Preparing run' : 'Ready to explore'}</span>
      </div>
      <div className="lab-scene">
        <Campus departments={departments} agents={false} animate={false} />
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
}
