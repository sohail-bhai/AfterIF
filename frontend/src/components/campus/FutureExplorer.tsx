import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowRight, Check, CircleSlash } from 'lucide-react'
import { number } from '../../api'
import type { Plan } from '../../types'
import { closestTestedPlanLabel, shareLayout } from '../labModel'
import { campusRun, qualifiedPlans, type CampusRun } from './model'
import { campusThumbnail } from './site'

const duration = [650, 700, 780, 1000]
const finalStage = duration.length - 1

type Tile = { plan: Plan; status: 'evaluated' | 'excluded' | 'screened' | 'qualified'; reason?: string }

function World({ tile, picked, onPick }: { tile: Tile; picked: boolean; onPick: (id: string) => void }) {
  const { plan, status, reason } = tile
  const face = <>
    <img src={campusThumbnail(status === 'excluded' ? undefined : plan)} alt="" width="280" height="168" decoding="async" />
    <span className="explorer-world-name" title={plan.label}>{plan.label}</span>
    {status !== 'evaluated' && <span className="explorer-world-status">
      {status === 'excluded' ? <><CircleSlash size={12} /> Excluded<span className="sr-only">. {reason}</span></> :
        status === 'qualified' ? <><Check size={13} /> Qualified</> : 'Did not qualify'}
    </span>}
  </>
  return <li data-world={plan.id} data-status={status} data-lead={picked || undefined}>
    {status === 'qualified' ? <button type="button" aria-label={plan.label} aria-pressed={picked}
      onClick={() => onPick(plan.id)}>{face}</button> : <div title={reason}>{face}</div>}
  </li>
}

export function FutureExplorer({ run, mode, playing, onShortlist, onCompare }: {
  run: CampusRun; mode: 'intro' | 'shortlist' | 'browse'; playing: boolean; onShortlist: () => void
  onCompare: (planId: string | null, requested: boolean) => void
}) {
  const intro = mode !== 'browse'
  const [step, setStep] = useState(mode === 'intro' ? 0 : finalStage)
  const [filter, setFilter] = useState(false)
  const gallery = useRef<HTMLDivElement>(null)
  const result = run.result
  const meta = result.run_meta
  const qualified = useMemo(() => qualifiedPlans(result), [result])
  const [chosen, setChosen] = useState<string | null>(() => qualified.find(({ plan }) => plan.id === run.choice?.plan.id)?.plan.id ??
    qualified[0]?.plan.id ?? null)
  const narrowed = intro ? step === finalStage : filter
  const featured = useMemo(() => chosen && chosen !== run.choice?.plan.id ? campusRun(result, chosen) : run, [chosen, result, run])
  const comparison = qualified.length === 0 ? featured.choice : featured.worlds[2]?.plan

  useEffect(() => {
    if (mode !== 'intro' || !playing) return
    if (step === finalStage && qualified.length > 1) { onShortlist(); return }
    const timer = window.setTimeout(() => {
      if (step === finalStage) onCompare(chosen, false)
      else if (step === finalStage - 1) {
        const lead = () => gallery.current?.querySelector<HTMLElement>('[data-lead] img') ?? null
        shareLayout('screening-shortlist', gallery.current, () => {
          flushSync(() => setStep(finalStage))
          return gallery.current
        }, [{ name: 'screened-campus', source: lead(), target: lead }])
      }
      else setStep(step + 1)
    }, duration[step])
    return () => window.clearTimeout(timer)
  }, [chosen, mode, onCompare, onShortlist, playing, qualified.length, step])

  const qualification = meta.status === 'partial' ? 'Testing ended before the checks could be completed.' : qualified.length === 0 ?
    'No plan passed every check.' : qualified.length === 1 ? 'One plan passed every model check.' :
      number.format(qualified.length) + ' plans passed. Choose one to compare with no action.'
  const summary = [
    'Every plan starts from the same waiting list.',
    result.rejected.length ? number.format(result.rejected.length) + ' ruled out by your limits before testing.' : 'All available plans fit your limits.',
    'Keep the plans that passed the operating checks.',
    qualification,
  ]
  const qualifiedIds = new Set(qualified.map(({ plan }) => plan.id))
  const tiles: Tile[] = (narrowed ? qualified : result.candidates).map(({ plan }) => ({
    plan, status: step >= 2 && meta.status === 'complete' ? qualifiedIds.has(plan.id) ? 'qualified' : 'screened' : 'evaluated',
  }))
  if (!narrowed && step >= 1) {
    const [first, ...others] = result.rejected.map(({ plan, reasons }): Tile => ({ plan, status: 'excluded', reason: reasons.join(' ') }))
    if (first) {
      if (intro) tiles.unshift(first)
      else tiles.push(first)
      tiles.push(...others)
    }
  }

  return <section className="future-explorer" aria-label="Future Explorer" data-step={step} data-paused={intro && !playing || undefined}>
    <header className="explorer-heading">
      <div>
        <p className="explorer-count"><strong>{number.format(meta.candidates_tested)}</strong> {meta.candidates_tested === 1 ? 'plan' : 'plans'} tested</p>
        <p className="explorer-statement" role="status">{summary[step]}</p>
      </div>
      <div className="explorer-tally">
        <dl aria-label="Screening summary">
          {step >= 1 && <div><dt>Ruled out by limits</dt><dd>{number.format(result.rejected.length)}</dd></div>}
          {step >= 2 && meta.status === 'complete' && <div data-passed={qualified.length > 0 || undefined}><dt>Passed all checks</dt><dd>{number.format(qualified.length)}</dd></div>}
        </dl>
        {!intro && <button type="button" className="lab-button" aria-pressed={filter} onClick={() => setFilter(!filter)}>Qualifying only</button>}
      </div>
    </header>
    <div className="explorer-gallery" ref={gallery} data-shortlist={narrowed || undefined} role="group" aria-label="Miniature campus gallery"
      tabIndex={tiles.length > 8 ? 0 : undefined}>
      {narrowed && <figure className="explorer-context-campus explorer-reference">
        <img src={campusThumbnail()} alt="" width="280" height="168" />
        <figcaption><span>Reference</span>{result.baseline.plan.label}</figcaption>
      </figure>}
      {tiles.length > 0 ? <ul className="explorer-worlds" aria-label={narrowed ? 'Qualified intervention worlds' : 'Intervention worlds'}>
        {tiles.map((tile) => <World key={tile.plan.id} tile={tile} picked={tile.plan.id === chosen} onPick={setChosen} />)}
      </ul> : <div className="explorer-empty">
        {(!narrowed || !comparison) && <img src={campusThumbnail()} alt="" width="280" height="168" />}
        <span>{narrowed ? 'See why the checks were missed and what you could change.' : 'You can still review what the model shows with no action.'}</span>
      </div>}
      {narrowed && comparison && <figure className="explorer-context-campus explorer-contrast">
        <img src={campusThumbnail(comparison.plan)} alt="" width="280" height="168" />
        <figcaption><span>{qualified.length ? 'Compared plan' : comparison.plan.id === result.closest_plan_id ? closestTestedPlanLabel :
          'Tested plan — not recommended'}</span>{comparison.plan.label}</figcaption>
      </figure>}
    </div>
    <footer className="explorer-footer">
      <div className="explorer-context">
        <p>{result.baseline.scenarios.map(({ label }) => label).join(' · ')}</p>
        <details className="explorer-run-details">
          <summary>Test details</summary>
          <p>{number.format(meta.actual_runs)} of {number.format(meta.planned_runs)} plan–future runs complete · {number.format(result.rejected.length)} excluded
            {meta.feasible_untested > 0 && ' · ' + number.format(meta.feasible_untested) + ' feasible outside this run'}</p>
          <p>{number.format(meta.candidates_tested)} evaluated plans · {number.format(meta.futures)} sets of simulated conditions</p>
        </details>
      </div>
      <div className="explorer-next">
        <span className="sr-only" role="group" aria-label="Featured campuses">{featured.worlds.map(({ plan }) => plan.plan.label).join(' / ')}</span>
        <button type="button" className="lab-button filled" onClick={() => onCompare(chosen, true)}>
          {qualified.length > 0 ? 'Compare the plans' : 'View test outcomes'} <ArrowRight size={16} />
        </button>
      </div>
    </footer>
  </section>
}
