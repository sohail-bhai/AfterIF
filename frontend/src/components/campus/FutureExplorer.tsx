import { number } from '../../api'
import type { CampusRun } from './model'

export function FutureExplorer({ run }: { run: CampusRun }) {
  const { run_meta: meta } = run.result
  const scenarios = run.result.baseline.scenarios
  return <section className="future-explorer-deck" aria-label="Future Explorer">
    <dl className="future-explorer-facts">
      <div><dt>Interventions evaluated</dt><dd>{number.format(meta.candidates_tested)}</dd></div>
      <div><dt>Named scenarios</dt><dd>{number.format(scenarios.length)}</dd></div>
      <div><dt>Sampled futures</dt><dd>{number.format(meta.futures)}</dd></div>
      <div><dt>Completed plan–future runs</dt><dd>{number.format(meta.actual_runs)}</dd></div>
    </dl>
    <ul className="future-explorer-groups" aria-label="Plan statuses">
      {run.searchGroups.map(({ label, color, marks }) => <li key={label}>
        <i style={{ background: color }} aria-hidden="true" /><b>{number.format(marks.length)}</b> {label}
      </li>)}
    </ul>
    <p>{scenarios.map(({ label }) => label).join(' · ')}</p>
  </section>
}
