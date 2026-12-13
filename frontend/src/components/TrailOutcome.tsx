import { useRef } from 'react'
import { ArrowLeft, ReceiptText } from 'lucide-react'
import { number, printDate, rupees } from '../api'
import { GOAL_PLAIN, SCENARIO_LABEL, TARGET_OUTCOME, VERDICT_LABEL, solution } from './solutions'
import { trailPlan, type TrailItem } from './trail'

const value = (item: number | null, unit = '') => item === null ? '—' : number.format(Math.round(item * 10) / 10) + unit

/** A completed test shown with its own immutable settings. It cannot start or approve a new decision. */
export function TrailOutcome({ item, onClose, onEvidence }: {
  item: TrailItem
  onClose: () => void
  onEvidence: (ids: string[]) => void
}) {
  const panel = useRef<HTMLElement>(null)
  const plan = trailPlan(item.result)
  const result = item.result
  const setup = item.setup
  const metric = TARGET_OUTCOME[setup.metric]
  const tested = plan?.outcome[metric] ?? null
  const info = item.solution ? solution(item.solution) : null
  const scope = result.planning_context?.scope
  const close = () => {
    onClose()
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.solution-trail, .plan-controls')?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
  }
  return <section ref={panel} className="card earlier-outcome" aria-label="Earlier test result" data-verdict={item.verdict}>
    <header className="outcome-head">
      <div>
        <span className="pill">Earlier test · read only</span>
        <h2>{info ? info.action : 'Comparison result'}</h2>
        <p className="subtle">{VERDICT_LABEL[item.verdict]} · {plan?.plan.label ?? item.label}</p>
        {item.problem && <p className="subtle">Finding · {item.problem}</p>}
      </div>
      <div className="solution-actions">
        <button type="button" className="text-button" onClick={() => onEvidence(plan?.evidence_ids ?? [])}>
          <ReceiptText size={15} /> Recorded evidence</button>
        <button type="button" className="button secondary" onClick={close}>
          <ArrowLeft size={15} /> Back to the current test</button>
      </div>
    </header>
    <p className="outcome-answer">{item.verdict === 'qualifies'
      ? 'This test reached the service goal and passed every required check when it ran.'
      : item.verdict === 'promising'
        ? 'This test reached the goal on average, but not every required check passed when it ran.'
        : item.verdict === 'incomplete'
          ? 'This run did not finish. The figures below are partial.'
          : 'This test fell short of the service goal when it ran.'}</p>
    <dl className="receipt-fields earlier-outcome-fields">
      <div><dt>Goal</dt><dd>{GOAL_PLAIN[setup.metric].aim} {setup.value} {GOAL_PLAIN[setup.metric].unit} within {setup.weeks} weeks</dd></div>
      <div><dt>Budget</dt><dd>{setup.budget ? rupees.format(Number(setup.budget)) : 'No budget cap'}</dd></div>
      <div><dt>Staffing rule</dt><dd>{setup.hiring === 'any' ? 'Staffing changes allowed'
        : setup.hiring === 'none' ? 'No additional staffing' : 'No permanent hiring'}</dd></div>
      <div><dt>Temporary counsellors</dt><dd>{plan?.plan.temporary_staff ?? 0}</dd></div>
      <div><dt>Conditions</dt><dd>{setup.scenarios.map((name) => SCENARIO_LABEL[name]).join(' · ')}</dd></div>
      <div><dt>Start and horizon</dt><dd>{plan?.plan.lead_weeks ? 'Week ' + (plan.plan.lead_weeks + 1) : 'Week 1'} · {setup.weeks} weeks</dd></div>
      <div><dt>Department scope</dt><dd>{scope ? printDate(scope.period.start) + '–' + printDate(scope.period.end, true) +
        (scope.department_ids.length ? ' · ' + scope.department_ids.length + ' selected' : ' · all departments') : 'Recorded in the run'}</dd></div>
      <div><dt>Dataset and model</dt><dd>{result.run_meta.dataset_version} · {result.run_meta.model_version}</dd></div>
      <div><dt>Result</dt><dd>{result.id}</dd></div>
    </dl>
    <div className="outcome-figures">
      <article><span>Typical completed wait</span><p><b>{value(plan?.outcome.final_four_week_median_days ?? null, ' days')}</b></p><small>Final four weeks or shorter horizon</small></article>
      <article><span>Requests still waiting</span><p><b>{value(plan?.outcome.pending ?? null)}</b></p><small>At the end of the horizon</small></article>
      <article><span>Against the goal</span><p><b>{value(tested, ' ' + GOAL_PLAIN[setup.metric].unit)}</b></p><small>Goal {setup.value} {GOAL_PLAIN[setup.metric].unit}</small></article>
      <article><span>Modeled cost</span><p><b>{plan ? rupees.format(plan.plan.modeled_cost_inr) : '—'}</b></p><small>Planning estimate</small></article>
    </div>
    <p className="subtle">These are the settings and figures the run recorded. They do not approve a decision under the
      current goal, budget or scope. Test again to use a different setting.</p>
  </section>
}
