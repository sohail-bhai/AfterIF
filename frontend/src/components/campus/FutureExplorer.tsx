import type { CSSProperties } from 'react'
import { ArrowRight, GitFork, Landmark } from 'lucide-react'
import { number } from '../../api'
import { ACTS, BRANCH_SEARCH_END, type CampusRun } from './model'

export function FutureExplorer({ run, playback }: { run: CampusRun; playback: boolean }) {
  const { run_meta: meta } = run.result
  const scenarios = run.result.baseline.scenarios
  return <section className="screening-view" aria-label="Future Explorer" data-playback={playback || undefined}
    style={playback ? { animationDuration: ACTS[2].duration * BRANCH_SEARCH_END + 'ms' } : undefined}>
    <header className="screening-header">
      <div>
        <h3><GitFork size={21} aria-hidden="true" /> Future Explorer</h3>
        <p>One mark per intervention. Outlined marks appear in the campus comparison.</p>
      </div>
      <dl className="screening-facts">
        <div><dt>Interventions evaluated</dt><dd>{number.format(meta.candidates_tested)}</dd></div>
        <div><dt>Named scenarios</dt><dd>{number.format(scenarios.length)}</dd></div>
        <div><dt>Sampled futures</dt><dd>{number.format(meta.futures)}</dd></div>
        <div><dt>Completed plan–future runs</dt><dd>{number.format(meta.actual_runs)}</dd></div>
      </dl>
    </header>
    <div className="screening-main">
      <div className="screening-catalogue">
        <h4>Intervention screening</h4>
        <ul className="screening-groups" aria-label="Plan statuses">
          {run.searchGroups.map(({ label, color, marks }) => <li key={label} style={{ '--status-color': color } as CSSProperties}>
            <span className="screening-status"><b>{number.format(marks.length)}</b> {label}</span>
            <div className="screening-marks" aria-hidden="true">
              {marks.map(({ name, featured }, i) => <span key={i} title={playback ? undefined : name}
                data-featured={featured || undefined} />)}
            </div>
          </li>)}
        </ul>
      </div>
      <ArrowRight className="screening-connector" size={21} aria-hidden="true" />
      <div className="screening-featured">
        <h4>Featured campuses</h4>
        {run.worlds.map(({ plan }, index) => <div key={plan.plan.id} className="screening-world" data-world-index={index}>
          <Landmark size={20} aria-hidden="true" />
          <div><span>{index === 0 ? 'Reference' : plan.eligible ? 'Qualifying intervention' : 'Evaluated intervention'}</span>
            <b>{plan.plan.label}</b></div>
        </div>)}
      </div>
    </div>
    <div className="screening-conditions">
      <b>Sampled conditions</b>
      {scenarios.map(({ name, label }) => <span key={name}>{label}</span>)}
      <small>Exclusions occur before simulation.</small>
    </div>
  </section>
}
