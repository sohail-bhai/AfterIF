import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ArrowDownRight, ArrowLeft, ArrowRight, Check, CircleAlert, GitFork, Pause, Play, RotateCcw, ScanSearch, SkipForward } from 'lucide-react'
import { number, rupees } from '../api'
import type { Department, Simulation } from '../types'
import { checkLabel, closestTestedPlanLabel, shareLayout, type ReviewView } from './labModel'
import { BrandMark } from './BrandMark'
import { CampusDrawing } from './campus/CampusDrawing'
import { InspectionControls, InspectionSummary, InspectionTransport, InspectionWorldLabels } from './campus/CampusInspection'
import { FutureExplorer } from './campus/FutureExplorer'
import { ACTS, ACT_STARTS, FILM_END, LAST_ACT, campusRun, compactChoice, displayedQueue, initialInspection, inspectRun, inspectionMaximum, playbackSample, qualifiedPlans,
  locate, planChanges, simulatedWeek, type CampusRun, type InspectionSelection } from './campus/model'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function CampusStandby({ departments }: { departments: Department[] }) {
  const time = useRef(0)
  return <div className="campus-viewport campus-standby" aria-label="Conceptual campus model">
    <div className="campus-annotation"><b>Alderbridge University</b><span>{departments.length} referral sources · shared wellbeing centre</span></div>
    <CampusDrawing departments={departments} time={time} playing={false} mobileWorld={0} />
  </div>
}

function WorldReadouts({ run, act, week }: { run: CampusRun; act: number; week: number }) {
  const operations = act === 4 || act === 5
  const opening = run.opening
  const queueWidth = (pending: number) => pending / run.maximum * 100 + '%'
  const slotWidth = (slots: number) => slots / run.maximumSlots * 100 + '%'
  return <div className="campus-readouts" aria-label="Compared futures" data-count={run.worlds.length} data-operations={operations || undefined}>
    {run.worlds.map((world, index) => {
      const { plan, failed, stress } = world
      const reading = displayedQueue(run, world, act, week)
      const changes = index === 0 ? [] : planChanges(plan.plan)
      const note = act >= 6 && failed.length > 0 ? failed[0] : undefined
      const qualified = act >= 6 && index > 0 && plan.eligible && run.result.run_meta.status === 'complete'
      const movement = opening !== null && reading !== null ? reading - opening : null
      const pendingGrew = movement !== null && movement > 0
      const appointments = operations ? playbackSample(run, world, act)?.outcome : undefined
      const booked = appointments ? Math.max(0, appointments.available_slots - appointments.unused_slots) : 0
      return <article key={plan.plan.id} data-world={plan.plan.id} data-failed={!!note || undefined}
        data-qualified={qualified || undefined} data-pressure={act >= 4 && pendingGrew || undefined} aria-label={plan.plan.label}>
        <header><span>{index === 0 ? 'Reference' : qualified ? 'Qualified' : 'Intervention'}</span><h4>{plan.plan.label}</h4></header>
        <div className="campus-queue"><strong>{reading === null ? '—' : number.format(reading)}</strong>
          <span>{reading === null ? 'Queue estimate unavailable' : 'pending · ' + (week ? 'week ' + week : 'opening')}</span></div>
        {reading !== null && <div className="campus-queue-meter" aria-hidden="true" data-pressure={pendingGrew || undefined}>
          <i style={{ inlineSize: queueWidth(opening === null ? reading : Math.min(reading, opening)) }} />
          {opening !== null && <><i className="campus-queue-overflow" style={{ inlineSize: queueWidth(Math.max(0, reading - opening)) }} />
            {operations && <b style={{ insetInlineStart: queueWidth(opening) }} />}</>}
        </div>}
        {appointments && <div className="campus-capacity-meter" role="img"
          aria-label={`${number.format(booked)} booked slots and ${number.format(appointments.unused_slots)} unused slots over the horizon`}>
          <i style={{ inlineSize: slotWidth(booked) }} /><i style={{ inlineSize: slotWidth(appointments.unused_slots) }} />
        </div>}
        {act === 3 && <p className="campus-world-note">{changes.length ? changes.join(' · ') : 'Original capacity'}
          {index > 0 && !!plan.added_weekly_slots && ' · ' + number.format(plan.added_weekly_slots) + ' added slots per week on average'}</p>}
        {operations && movement !== null && <p className="campus-world-note" data-pressure={pendingGrew || undefined}>
          {movement === 0 ? 'Same as the opening queue' : 'Queue ' + (pendingGrew ? 'grew' : 'shrank') + ' since opening'}
          {act === 5 && stress && ' · ' + number.format(stress.outcome.completion_rate) + '% completed over the horizon'}</p>}
        {note && <p className="campus-world-note campus-world-fail"><b>Missed check</b> {checkLabel(note.name)}.</p>}
        {qualified && <p className="campus-world-note"><Check size={13} /> Passed the checks on a fresh set of modeled conditions.</p>}
        {act === 6 && index > 0 && !qualified && !note && <p className="campus-world-note">Qualification was not established. See run validation.</p>}
      </article>
    })}
  </div>
}

type PlaybackProps = {
  initialPlan?: string
  guided?: boolean
  result: Simulation
  departments: Department[]
  autoPlay: boolean
  active: boolean
  goalLabel?: string
  presentationAction: ReactNode
  onFeaturePlan: (planId: string) => void
  onReview: (view: ReviewView, planId: string | null, sourceTitle?: HTMLElement | null) => void
}

export function CampusPlayback({ initialPlan, guided, result, departments, autoPlay, active, goalLabel, presentationAction, onFeaturePlan, onReview }: PlaybackProps) {
  const [featuredPlan, setFeaturedPlan] = useState<string | null>(initialPlan ?? null)
  const run = useMemo(() => campusRun(result, featuredPlan), [result, featuredPlan])
  const [motionReduced, setMotionReduced] = useState(reduced)
  const initialPlay = autoPlay && !motionReduced
  const openingAct = guided ? 2 : 0
  const time = useRef(initialPlay ? ACT_STARTS[openingAct] : FILM_END)
  const choiceIndex = Math.max(0, run.worlds.findIndex(({ plan }) => plan === run.choice))
  const shown = useRef({ act: initialPlay ? openingAct : LAST_ACT, week: initialPlay ? 0 : run.horizon, compactWorld: initialPlay ? 0 : choiceIndex })
  const [{ act, week, compactWorld }, setShown] = useState(shown.current)
  const [mode, setMode] = useState<'playing' | 'paused' | 'manual'>(initialPlay ? 'playing' : 'manual')
  const [mobileWorld, setMobileWorld] = useState<number | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const scene = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const timeline = useRef<HTMLInputElement>(null)
  const inspectButton = useRef<HTMLButtonElement>(null)
  const [selection, setSelection] = useState<InspectionSelection | null>(null)
  const [emphasized, setEmphasized] = useState<string | null>(null)
  const [explorer, setExplorer] = useState<'intro' | 'shortlist' | 'browse' | null>(() => initialPlay ? guided ? null : 'intro' :
    autoPlay && qualifiedPlans(result).length > 1 ? 'shortlist' : null)
  const exploring = explorer !== null
  const intro = explorer === 'intro' || explorer === 'shortlist'
  const showShortlist = useCallback(() => setExplorer('shortlist'), [])
  const maximum = useMemo(() => inspectionMaximum(run), [run])
  const inspection = selection && !exploring ? inspectRun(run, selection, maximum) : undefined

  const publish = useCallback((elapsed: number) => {
    const next = locate(elapsed)
    const week = Math.floor(simulatedWeek(next, run.horizon, !!run.stress))
    const compactWorld = compactChoice(next) > .5 ? choiceIndex : 0
    if (next.act !== shown.current.act || week !== shown.current.week || compactWorld !== shown.current.compactWorld) {
      shown.current = { act: next.act, week, compactWorld }
      setShown(shown.current)
    }
    if (elapsed >= FILM_END) setMode('manual')
  }, [choiceIndex, run.horizon, run.stress])

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = () => {
      setMotionReduced(query.matches)
      if (query.matches) {
        setMode('manual')
        setExplorer((current) => current === 'intro' ? null : current)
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
    setExplorer(null)
    setMode('manual')
    time.current = ACT_STARTS[next] + ACTS[next].duration - 1
    publish(time.current)
    // A manual selection can change the frame within the same act.
    setShown({ ...shown.current })
  }

  function replay() {
    setSelection(null)
    setExplorer(null)
    setMobileWorld(null)
    if (motionReduced) { choose(0); return }
    time.current = 0
    setMode('playing')
    publish(0)
  }

  function toggle() {
    if (mode === 'playing') { setMode('paused'); return }
    if (mode === 'manual') time.current = ACT_STARTS[act]
    setMode('playing')
  }

  function openInspection() {
    time.current = FILM_END
    setMode('manual')
    setMobileWorld(null)
    setSelection(initialInspection(run))
    requestAnimationFrame(() => timeline.current?.focus())
  }

  function resetInspection() {
    setSelection(null)
    setEmphasized(null)
    setExplorer(null)
    requestAnimationFrame(() => inspectButton.current?.focus())
  }

  function changeInspection(change: Partial<InspectionSelection>) {
    setSelection((current) => current && { ...current, ...change })
  }

  function focusCampus(index: number | null) {
    const plate = scene.current?.querySelector<HTMLElement>('[data-model-plate]') ?? null
    shareLayout('inspection-campus', plate, () => {
      flushSync(() => { setEmphasized(null); changeInspection({ focus: index }) })
      timeline.current?.focus({ preventScroll: true })
      return plate
    })
  }

  function toggleExplorer() {
    if (mode === 'playing') setMode('paused')
    setExplorer((current) => current ? null : 'browse')
  }

  function compareFromExplorer(planId: string | null, requested: boolean) {
    const focusHeading = requested || scene.current?.contains(document.activeElement)
    const specimen = scene.current?.querySelector<HTMLElement>('.explorer-worlds [data-lead] img') ??
      scene.current?.querySelector<HTMLElement>('.explorer-reference img') ?? null
    shareLayout('future-worlds', scene.current, () => {
      flushSync(() => {
        if (planId && requested) onFeaturePlan(planId)
        if (planId && planId !== run.choice?.plan.id) {
          setFeaturedPlan(planId)
          setMobileWorld(null)
          setEmphasized(null)
          if (selection?.alternative === planId) {
            setSelection({ ...selection, alternative: run.choice?.plan.id ?? '', focus: selection.focus === 2 ? 1 : selection.focus })
          }
        }
        if (intro && !motionReduced) {
          setExplorer(null)
          if (requested) setMode('playing')
        } else if (selection) setExplorer(null)
        else choose(2)
      })
      if (focusHeading) heading.current?.focus({ preventScroll: true })
      return scene.current
    }, [{ name: 'model-plate', source: specimen,
      target: () => scene.current?.querySelector<HTMLElement>('[data-model-plate]') ?? null }])
  }

  const chosen = run.choice
  const median = chosen?.outcome.final_four_week_median_days
  const baseline = result.baseline.outcome.final_four_week_median_days
  const qualified = chosen?.eligible && result.run_meta.status === 'complete'
  const excluded = result.rejected[0]
  const displayedPlans = inspection && inspection.focus !== null ? inspection.worlds.slice(inspection.focus, inspection.focus + 1) :
    inspection?.worlds ?? run.worlds
  const staffed = displayedPlans.some(({ plan }) => plan.plan.temporary_staff > 0)
  const recover = displayedPlans.some(({ plan }) => plan.plan.recover_slots)

  const inspectedCampus = inspection?.worlds[inspection.focus ?? choiceIndex]?.plan.plan.label
  const activeMobileWorld = mobileWorld ?? compactWorld
  return <div className="campus-playback" data-act={ACTS[act].name} data-mode={mode} data-inspecting={!!inspection || undefined}>
    <header className="campus-topbar">
      <div><p><span data-model-mark><BrandMark size={21} /></span> {exploring ? result.run_meta.status === 'partial' ? 'Showing partial test results' : 'Showing completed test results' :
        inspection ? 'Campus inspection' : 'Simulation playback'}</p>
      <div className="campus-model-title"><h2 tabIndex={-1} ref={heading}>{exploring ? 'Tested plans' : 'Explore possible futures'}</h2>
        {goalLabel && <span className="lab-goal">{goalLabel}</span>}</div></div>
      <div className="lab-actions">
        {presentationAction}
        {!intro && <button className="lab-button" type="button" aria-expanded={exploring} onClick={toggleExplorer}>
          {exploring ? <><ArrowLeft size={15} /> Return to campus</> : <><GitFork size={15} /> Future Explorer</>}
        </button>}
        {selection && <button className="lab-button" type="button" onClick={resetInspection}><ArrowLeft size={15} /> Reset to overview</button>}
        {(!exploring || explorer === 'intro') && !motionReduced && act < LAST_ACT && <button className="lab-button" type="button" onClick={toggle}>
          {mode === 'playing' ? <Pause size={15} /> : <Play size={15} />}
          {mode === 'playing' ? 'Pause' : mode === 'paused' ? 'Resume' : 'Play from here'}
        </button>}
        {!intro && <button className="lab-button" type="button" onClick={replay}><RotateCcw size={15} /> Replay</button>}
        {(!exploring || intro) && act < LAST_ACT && <button className="lab-button" type="button" onClick={() => choose(LAST_ACT)}>
          <SkipForward size={15} /> Skip animation
        </button>}
      </div>
    </header>

    <div className="campus-film" aria-label={inspection ? 'Inspect completed simulation' : 'Virtual campus playback'}>
      {inspection && <InspectionControls run={run} frame={inspection} onChange={changeInspection} onCompare={() => focusCampus(null)} />}
      <div className="campus-viewport" ref={scene} data-split={act >= 2 || undefined} data-exploring={exploring || undefined}>
        <CampusDrawing departments={departments} run={run} time={time} mobileWorld={mobileWorld} inspection={inspection}
          exploring={exploring} playing={active && mode === 'playing' && !inspection && !exploring} onFrame={publish} />
        {explorer && <FutureExplorer run={run} mode={explorer} playing={active && mode === 'playing'} onShortlist={showShortlist} onCompare={compareFromExplorer} />}
        {!exploring && <div className="campus-annotation" role="status">
          {inspection?.focus === null ? <>
            <b className="campus-compare-wide">Compare the campus queues</b>
            <b className="campus-compare-compact">{inspectedCampus}</b>
          </> : <b>{inspection ? inspectedCampus :
            act === LAST_ACT ? qualified ? 'A future that meets the goal.' : 'The closest modeled result.' :
              act === 5 && !run.stress ? 'Read the modeled horizon.' :
                act === 5 && week === 0 ? 'Return to the shared opening.' : ACTS[act].title}</b>}
          <span>{inspection?.label ?? (act < 2 ? 'Alderbridge University' :
            act < 4 ? 'Paired opening conditions' : act >= 5 && run.stress ? run.stress.label :
              run.reference?.label ?? 'Reference scenario')}{act >= 2 && act < 4 && run.opening !== null ? ' · ' + number.format(run.opening) + ' pending' : ''}</span>
        </div>}
        {!exploring && !inspection && act >= 4 && <div className="campus-week"><span>{week === 0 ? 'Opening' : 'Modeled week'}</span>
          <b>{String(week).padStart(2, '0')}<i> / {String(run.horizon).padStart(2, '0')}</i></b></div>}
        {inspection?.focus === null && <InspectionWorldLabels frame={inspection} emphasized={emphasized}
          onEmphasis={setEmphasized} onInspect={focusCampus} />}
        {!exploring && act !== 2 && <div className="campus-key" aria-label="Campus map legend">
          <span><i /> Referral flow</span><span><i /> Waiting density</span>
          {(inspection || act >= 4) && <span data-key="overflow"><i /> Above opening queue</span>}
          {!inspection && (act === 4 || act === 5) && <span data-key="opening"><i /> Opening queue mark</span>}
          {act >= 1 && <span data-key="slots"><i /><i /> Booked / unused slots · horizon</span>}
          {act >= 3 && staffed && <span data-key="capacity"><i /> Temporary capacity</span>}
          {act >= 3 && recover && <span data-key="recovery"><i /> Rebooking route</span>}
        </div>}
        {!exploring && !inspection && act >= 2 && run.worlds.length > 1 && <div className="campus-camera" role="group" aria-label="Focus a campus">
          {run.worlds.map(({ plan }, index) => <button key={plan.plan.id} type="button" aria-label={'View ' + plan.plan.label}
            aria-pressed={activeMobileWorld === index} onClick={() => setMobileWorld(index)}>{index === 0 ? 'No action' :
              act >= 6 && plan === chosen ? qualified ? 'Qualified plan' : 'Closest plan' : 'Plan ' + index}</button>)}
        </div>}
      </div>
      {inspection && <InspectionTransport frame={inspection} timeline={timeline} onChange={changeInspection} />}
      {!exploring && (inspection ?
        <InspectionSummary frame={inspection} emphasized={emphasized} onEmphasis={setEmphasized} onReview={onReview} /> : <div className="campus-deck">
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
        <div><span>{qualified ? 'Passed every model check' : result.run_meta.status === 'partial' ? 'Testing ended early' : 'No plan passed every check'}</span>
          <h3 ref={title}>{chosen?.plan.label ?? 'Revisit the operating constraints'}</h3>
          {!qualified && chosen && chosen.plan.id === result.closest_plan_id && <p className="campus-closest">{closestTestedPlanLabel}</p>}
          {chosen && <p>{qualified ? 'Check longer waits before drafting your next step.' :
            'Review which checks the plan missed before changing the goal or limits.'}</p>}</div>
        {chosen && <dl><div><dt>Projected median across futures</dt><dd>{median != null ? number.format(median) + ' days' : 'Unavailable'}</dd>
          {baseline != null && <small>vs {number.format(baseline)} days with no action</small>}</div>
          <div><dt>Modeled cost</dt><dd>{rupees.format(chosen.plan.modeled_cost_inr)}</dd></div></dl>}
        <div className="verdict-actions">
          <button className="lab-button" type="button" ref={inspectButton} onClick={openInspection}><ScanSearch size={15} /> Inspect futures</button>
          {chosen && <button className={'lab-button' + (qualified ? ' filled' : '')} type="button" onClick={() => onReview('crash', chosen.plan.id, title.current)}>
            Check longer waits <ArrowDownRight size={15} /></button>}
          <button className={'lab-button' + (qualified ? '' : ' filled')} type="button" onClick={() => onReview('brief', chosen?.plan.id ?? null, title.current)}>
            Review the result <ArrowRight size={15} /></button>
        </div>
      </div>}
      </div>)}
    </div>

    <div className="campus-transport">
      {!selection && !exploring && <nav aria-label="Playback stages">
        {ACTS.map(({ name }, index) => <button key={name} type="button" aria-label={name}
          aria-current={act === index ? 'step' : undefined} data-complete={index < act || undefined} onClick={() => choose(index)}>
          <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{name}
        </button>)}
      </nav>}
      {!exploring && <div className="campus-credits"><span>Conceptual campus · representative student agents show aggregate flows and queues</span>
        <span>{number.format(result.run_meta.actual_runs)} plan–future runs · {result.run_meta.status === 'partial' ? 'partial run' : 'computation complete'}</span></div>}
    </div>
  </div>
}
