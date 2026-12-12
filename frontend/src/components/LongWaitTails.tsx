import { useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, Clock3, ReceiptText } from 'lucide-react'
import { number } from '../api'
import type { Outcome, PlanResult } from '../types'

const POPULATION_SIZE = 100
const share = (long: number, total: number) => total > 0 ? Math.min(100, long / total * 100) : 0
const counts = (long: number, total: number) => number.format(long) + ' / ' + number.format(total)

export function completedLateShare(outcome: Pick<Outcome, 'completed_over_21' | 'served'>) {
  return share(outcome.completed_over_21, outcome.served)
}

function CompletedPopulation({ result, selected, revealed, otherDots }: {
  result: PlanResult; selected?: boolean; revealed: boolean; otherDots: number | null
}) {
  const { median_wait_days: median, served, completed_over_21: over } = result.outcome
  const latePercent = completedLateShare(result.outcome)
  const lateDots = Math.round(latePercent)
  return <article className={'wait-population-card' + (selected ? ' is-selected' : '')} aria-label={result.plan.label}>
    <div className="wait-population-median">
      <span className="wait-plan-role">{selected ? 'Selected plan' : 'Comparison'}</span>
      <h3 data-crash-title={selected || undefined}>{result.plan.label}</h3>
      <p><strong>{median === null ? 'Unavailable' : number.format(median) + ' days'}</strong> Median wait for a completed visit</p>
    </div>
    {revealed && <div className="wait-population-reveal">
      {served > 0 ? <>
        <svg className="wait-population" viewBox="0 0 288 82" aria-hidden="true" focusable="false">
          {Array.from({ length: POPULATION_SIZE }, (_, index) => {
            const x = 11 + Math.floor(index / 5) * 14
            const y = 11 + (index % 5) * 15
            const late = index >= POPULATION_SIZE - lateDots
            const difference = late && otherDots !== null && index < POPULATION_SIZE - otherDots
            return <circle key={index} className={late ? 'late' : 'within'} data-difference={difference || undefined}
              cx={x} cy={y} r="4.9" style={{
                '--dot-x': (144 - x) * .38 + 'px', '--dot-y': (41 - y) * .55 + 'px', '--dot-delay': Math.floor(index / 5) * 14 + 'ms',
              } as CSSProperties} />
          })}
        </svg>
        <div className="wait-population-stats">
          <p><strong>{number.format(latePercent)}%</strong><span>over 21 days</span></p>
          <p><b>{counts(over, served)}</b><span>average late / completed visits</span></p>
        </div>
      </> : <p className="wait-population-empty">No completed visits in these futures.</p>}
    </div>}
  </article>
}

function PendingLane({ label, long, total }: { label: string; long: number; total: number }) {
  const percent = share(long, total)
  return <div className="wait-lane">
    <span>{label}</span>
    <div className={'wait-bar' + (total === 0 ? ' empty' : '')} aria-hidden="true"><i style={{ inlineSize: percent + '%' }} /></div>
    <b>{total > 0 ? number.format(percent) + '% · ' + counts(long, total) : 'No pending referrals'}</b>
  </div>
}

export function LongWaitTails({ reference, plan, medianGap, compareControl, accessNote, onEvidence }: {
  reference: PlanResult; plan: PlanResult; medianGap: number | null; compareControl: ReactNode; accessNote?: ReactNode; onEvidence: () => void
}) {
  const [revealed, setRevealed] = useState(false)
  const referenceShare = completedLateShare(reference.outcome)
  const selectedShare = completedLateShare(plan.outcome)
  const difference = selectedShare - referenceShare
  const comparable = plan.outcome.served > 0 && reference.outcome.served > 0
  const differenceDots = Math.abs(Math.round(selectedShare) - Math.round(referenceShare))
  return <section className="wait-tail outcome-story" aria-label="Long-wait distribution" data-revealed={revealed || undefined}>
    <div className="card-top">
      <div><div className="section-marker"><Clock3 size={20} /><h2>Who waits past three weeks?</h2></div>
        <p className="subtle">{medianGap !== null && medianGap <= 2 ?
          'The median waits are ' + number.format(medianGap) + ' days apart. See how often students waited longer than three weeks.' :
          'Compare how often students waited more than three weeks before a completed first visit.'}</p></div>
      <div className="outcome-tools">{compareControl}
        <button className="text-button chart-proof" onClick={onEvidence}><ReceiptText size={16} /> Proof</button>
      </div>
    </div>
    <div className="outcome-choice">
      <button className={'button ' + (revealed ? 'secondary' : 'primary')} type="button" aria-expanded={revealed}
        onClick={() => setRevealed(!revealed)}>
        {revealed ? 'Show median waits only' : 'Compare waits over 21 days'} {!revealed && <ArrowDown size={16} />}
      </button>
    </div>
    <div className="wait-population-pair">
      <CompletedPopulation key={reference.plan.id} result={reference} revealed={revealed} otherDots={comparable ? Math.round(selectedShare) : null} />
      <CompletedPopulation key={plan.plan.id} result={plan} selected revealed={revealed} otherDots={comparable ? Math.round(referenceShare) : null} />
    </div>
    {revealed && <>
    <div className="wait-impact">
      {comparable && Math.abs(difference) >= .05 && <p className="wait-gap" role="status"><strong>{number.format(Math.abs(difference))} percentage points
        {difference < 0 ? ' lower' : ' higher'}</strong><span>Share waiting over 21 days with the selected plan.</span></p>}
      <div><div className="wait-legend"><span><i /> Within 21 days</span><span><i /> Over 21 days</span>
        {comparable && differenceDots > 0 && <span data-difference><i /> Rounded gap between plans</span>}
      </div>
      <p className="wait-population-note">100 dots per modeled population, rounded to whole percentages.</p></div>
    </div>
    {accessNote}
    <section className="wait-pending" aria-label="Pending referrals at horizon end">
      <h3>Still pending at the end</h3>
      <p className="subtle">Pending more than 21 days / all pending referrals, averaged across matched futures.</p>
      <div className="wait-tail-pairs">
        <PendingLane label="Comparison" long={reference.outcome.pending_over_21} total={reference.outcome.pending} />
        <PendingLane label="Selected plan" long={plan.outcome.pending_over_21} total={plan.outcome.pending} />
      </div>
    </section>
    </>}
  </section>
}
