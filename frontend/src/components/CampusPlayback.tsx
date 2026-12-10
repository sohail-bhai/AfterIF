import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ArrowDownRight, ArrowRight, Check, CircleAlert, GitFork, Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { number, rupees } from '../api'
import type { Department, Simulation } from '../types'
import type { ReviewView } from './labModel'
import { ACTS, ACT_STARTS, FILM_END, LAST_ACT, campusRun, displayedQueue, locate, planChanges, simulatedWeek, type CampusRun } from './campus/model'
import { campusPainter } from './campus/site'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type DrawProps = {
  departments: Department[]
  run?: CampusRun
  time: RefObject<number>
  playing: boolean
  mobileWorld: number
  onFrame?: (time: number) => void
}

function CampusDrawing({ departments, run, time, playing, mobileWorld, onFrame }: DrawProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const draw = useRef<(() => void) | null>(null)
  const layout = useRef({ mobileWorld })

  useLayoutEffect(() => {
    const node = canvas.current!
    const context = node.getContext('2d')
    if (!context) return
    let paint: ReturnType<typeof campusPainter> | undefined
    let width = 0
    let height = 0
    draw.current = () => {
      if (width && height) paint?.({ width, height, cursor: locate(time.current), run, mobileWorld: layout.current.mobileWorld })
    }
    const observer = new ResizeObserver(([entry]) => {
      const rect = entry.contentRect
      if (!(rect.width && rect.height)) return
      paint ??= campusPainter(context, departments)
      width = rect.width
      height = rect.height
      const dpr = Math.min(window.devicePixelRatio || 1, 1.65)
      node.width = Math.round(width * dpr)
      node.height = Math.round(height * dpr)
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw.current?.()
    })
    observer.observe(node)
    return () => { observer.disconnect(); draw.current = null }
  }, [departments, run, time])

  useLayoutEffect(() => {
    layout.current.mobileWorld = mobileWorld
    if (!playing) draw.current?.()
  })

  useEffect(() => {
    if (!playing) return
    const start = performance.now() - time.current
    let frame: number
    const tick = (now: number) => {
      time.current = Math.min(FILM_END, Math.max(0, now - start))
      draw.current?.()
      onFrame?.(time.current)
      if (time.current < FILM_END) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [onFrame, playing, time])

  return <canvas ref={canvas} className="campus-drawing" aria-hidden="true" />
}

export function CampusStandby({ departments }: { departments: Department[] }) {
  const time = useRef(0)
  return <div className="campus-viewport campus-standby" aria-label="Conceptual campus model">
    <div className="campus-annotation"><b>Alderbridge University</b><span>{departments.length} referral sources · shared wellbeing centre</span></div>
    <CampusDrawing departments={departments} time={time} playing={false} mobileWorld={0} />
  </div>
}

function WorldReadouts({ run, act, week }: { run: CampusRun; act: number; week: number }) {
  return <div className="campus-readouts" aria-label="Compared futures" data-count={run.worlds.length}>
    {run.worlds.map((world, index) => {
      const { plan, failed, stress } = world
      const reading = displayedQueue(run, world, act, week)
      const changes = index === 0 ? [] : planChanges(plan.plan)
      const note = act >= 6 && failed.length > 0 ? failed[0] : undefined
      const qualified = act >= 6 && index > 0 && plan.eligible
      const pendingGrew = stress && run.opening !== null && reading !== null && reading > run.opening
      return <article key={plan.plan.id} data-world={plan.plan.id} data-failed={!!note || undefined} aria-label={plan.plan.label}>
        <header><span>{index === 0 ? 'Reference' : qualified ? 'Qualified' : 'Intervention'}</span><h4>{plan.plan.label}</h4></header>
        <div className="campus-queue"><strong>{reading === null ? '—' : number.format(reading)}</strong>
          <span>{reading === null ? 'Queue estimate unavailable' : 'pending · ' + (week ? 'week ' + week : 'opening')}</span></div>
        {act === 3 && <p className="campus-world-note">{changes.length ? changes.join(' · ') : 'Original capacity'}
          {index > 0 && !!plan.added_weekly_slots && ' · ' + number.format(plan.added_weekly_slots) + ' added slots per week on average'}</p>}
        {act === 5 && stress && <p className="campus-world-note" data-pressure={pendingGrew || undefined}>
          {number.format(stress.outcome.completion_rate)}% completed · {pendingGrew ? 'Queue grew since opening' :
            'Guarded target ' + number.format(stress.target_fraction * 100) + '%'}</p>}
        {note && <p className="campus-world-note campus-world-fail"><b>{note.name} check failed</b> {note.explanation}</p>}
        {qualified && <p className="campus-world-note"><Check size={13} /> Operational checks and independent validation passed.</p>}
        {act === 6 && index > 0 && !qualified && !note && <p className="campus-world-note">Qualification was not established. See run validation.</p>}
      </article>
    })}
  </div>
}

type PlaybackProps = {
  result: Simulation
  departments: Department[]
  autoPlay: boolean
  active: boolean
  presentationAction: ReactNode
  onReview: (view: ReviewView, planId: string | null, sourceTitle?: HTMLElement | null) => void
}

export function CampusPlayback({ result, departments, autoPlay, active, presentationAction, onReview }: PlaybackProps) {
  const run = useMemo(() => campusRun(result), [result])
  const [motionReduced, setMotionReduced] = useState(reduced)
  const initialPlay = autoPlay && !motionReduced
  const time = useRef(initialPlay ? 0 : FILM_END)
  const shown = useRef({ act: initialPlay ? 0 : LAST_ACT, week: initialPlay ? 0 : run.horizon })
  const [{ act, week }, setShown] = useState(shown.current)
  const [mode, setMode] = useState<'playing' | 'paused' | 'manual'>(initialPlay ? 'playing' : 'manual')
  const choiceIndex = Math.max(0, run.worlds.findIndex(({ plan }) => plan === run.choice))
  const [mobileWorld, setMobileWorld] = useState(initialPlay ? 0 : choiceIndex)
  const title = useRef<HTMLHeadingElement>(null)

  const publish = useCallback((elapsed: number) => {
    const next = locate(elapsed)
    const week = Math.floor(simulatedWeek(next, run.horizon))
    if (next.act !== shown.current.act || week !== shown.current.week) {
      if (next.act === LAST_ACT && shown.current.act !== LAST_ACT) setMobileWorld(choiceIndex)
      shown.current = { act: next.act, week }
      setShown(shown.current)
    }
    if (elapsed >= FILM_END) setMode('manual')
  }, [choiceIndex, run.horizon])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => {
      setMotionReduced(query.matches)
      if (query.matches) {
        setMode('manual')
        const current = locate(time.current).act
        time.current = ACT_STARTS[current] + ACTS[current].duration - 1
        publish(time.current)
      }
    }
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [publish])

  useEffect(() => {
    if (!active && mode === 'playing') setMode('paused')
  }, [active, mode])

  function choose(next: number) {
    setMode('manual')
    time.current = ACT_STARTS[next] + ACTS[next].duration - 1
    publish(time.current)
    // A manual selection can change the frame within the same act.
    setShown({ ...shown.current })
  }

  function replay() {
    if (motionReduced) { choose(0); return }
    time.current = 0
    setMobileWorld(0)
    setMode('playing')
    publish(0)
  }

  function toggle() {
    if (mode === 'playing') { setMode('paused'); return }
    if (mode === 'manual') time.current = ACT_STARTS[act]
    setMode('playing')
  }

  const chosen = run.choice
  const median = chosen?.outcome.final_four_week_median_days
  const baseline = result.baseline.outcome.final_four_week_median_days
  const qualified = chosen?.eligible && result.run_meta.status === 'complete'
  const excluded = result.rejected[0]

  return <div className="campus-playback" data-act={ACTS[act].name} data-mode={mode}>
    <header className="campus-topbar">
      <div><p><GitFork size={15} /> Simulation playback</p><h2>Parallel Futures</h2></div>
      <div className="lab-actions">
        {presentationAction}
        {!motionReduced && act < LAST_ACT && <button className="lab-button" type="button" onClick={toggle}>
          {mode === 'playing' ? <Pause size={15} /> : <Play size={15} />}
          {mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Play from here'}
        </button>}
        <button className="lab-button" type="button" onClick={replay}><RotateCcw size={15} /> Replay</button>
        {act < LAST_ACT && <button className="lab-button" type="button" onClick={() => choose(LAST_ACT)}>
          <SkipForward size={15} /> Skip animation
        </button>}
      </div>
    </header>

    <div className="campus-film" aria-label="Virtual campus playback">
      <div className="campus-viewport" data-split={act >= 2 || undefined}>
        <CampusDrawing departments={departments} run={run} time={time} mobileWorld={mobileWorld}
          playing={active && mode === 'playing'} onFrame={publish} />
        <div className="campus-annotation" role="status">
          <b>{act === LAST_ACT ? qualified ? 'A future that meets the goal.' : 'The closest modeled result.' : ACTS[act].title}</b>
          <span>{act < 2 ? 'Alderbridge University' :
            act < 4 ? 'Paired opening conditions' : act >= 5 && run.stress ? run.stress.label :
              run.reference?.label ?? 'Reference scenario'}{act >= 2 && act < 4 && run.opening !== null ? ' · ' + number.format(run.opening) + ' pending' : ''}</span>
        </div>
        {act >= 4 && <div className="campus-week"><span>Modeled week</span><b>{String(week).padStart(2, '0')}<i> / {String(run.horizon).padStart(2, '0')}</i></b></div>}
        {(act < 2 || act > 3) && <div className="campus-key" aria-label="Campus map legend">
          <span><i /> Referral flow</span><span><i /> Waiting density</span>
          {act >= 5 && run.stress && <span><i /> Queue grew under stress</span>}
        </div>}
        {act >= 2 && run.worlds.length > 1 && <div className="campus-camera" role="group" aria-label="Focus a campus">
          {run.worlds.map(({ plan }, index) => <button key={plan.plan.id} type="button" aria-label={'View ' + plan.plan.label}
            aria-pressed={mobileWorld === index} onClick={() => setMobileWorld(index)}>{index === 0 ? 'No action' :
              act >= 6 && plan === chosen ? qualified ? 'Qualified plan' : 'Closest plan' : 'Plan ' + index}</button>)}
        </div>}
      </div>
      <div className="campus-deck">
      {act < 2 && <div className="campus-origin">
        <div><span>Shared opening conditions</span><h3>Alderbridge University</h3></div>
        <dl><div><dt>Referral sources</dt><dd>{departments.length}</dd></div>
          <div><dt>Pending referrals</dt><dd>{run.opening === null ? 'Unavailable' : number.format(run.opening)}</dd></div></dl>
      </div>}
      {act >= 2 && act < LAST_ACT && <WorldReadouts run={run} act={act} week={week} />}
      {act === 6 && excluded && <div className="campus-exclusion">
        <CircleAlert size={15} /><p><b>Excluded before simulation</b> {excluded.plan.label} · {excluded.reasons[0]}</p>
      </div>}
      {act === LAST_ACT && <div className="campus-verdict">
        <div><span>{qualified ? 'Qualifies for local review' : 'No intervention qualified'}</span>
          <h3 ref={title}>{chosen?.plan.label ?? 'Revisit the operating constraints'}</h3>
          {chosen && <p>{qualified ? 'Operational checks and independent validation passed.' :
            chosen.guardrails.find(({ status }) => status === 'fail')?.explanation ?? 'Review the model limits before choosing a next step.'}</p>}</div>
        {chosen && <dl><div><dt>Projected median across futures</dt><dd>{median != null ? number.format(median) + ' days' : 'Unavailable'}</dd>
          {baseline != null && <small>vs {number.format(baseline)} days with no action</small>}</div>
          <div><dt>Modeled cost</dt><dd>{rupees.format(chosen.plan.modeled_cost_inr)}</dd></div></dl>}
        <div className="verdict-actions">
          {chosen && <button className="lab-button" type="button" onClick={() => onReview('crash', chosen.plan.id)}>
            Open CrashTest <ArrowDownRight size={15} /></button>}
          <button className="lab-button filled" type="button" onClick={() => onReview('brief', chosen?.plan.id ?? null, title.current)}>
            Review decision brief <ArrowRight size={15} /></button>
        </div>
      </div>}
      </div>
    </div>

    <div className="campus-transport">
      <nav aria-label="Playback stages">
        {ACTS.map(({ name }, index) => <button key={name} type="button" aria-label={name}
          aria-current={act === index ? 'step' : undefined} data-complete={index < act || undefined} onClick={() => choose(index)}>
          <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{name}
        </button>)}
      </nav>
      <div className="campus-credits"><span>Conceptual campus · markers represent aggregate flows and queues</span>
        <span>{number.format(result.run_meta.actual_runs)} plan–future runs · {result.run_meta.status === 'partial' ? 'partial run' : 'computation complete'}</span></div>
    </div>
  </div>
}
