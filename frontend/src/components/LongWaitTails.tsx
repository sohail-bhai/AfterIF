import { useState, type CSSProperties } from 'react'
import { ArrowDown, Clock3, ReceiptText } from 'lucide-react'
import { number } from '../api'
import type { PlanResult } from '../types'

const POPULATION_SIZE = 100
const share = (long: number, total: number) => total > 0 ? Math.min(100, long / total * 100) : 0
const counts = (long: number, total: number) => number.format(long) + ' / ' + number.format(total)

function CompletedPopulation({ result, selected, revealed }: { result: PlanResult; selected?: boolean; revealed: boolean }) {
  const { median_wait_days: median, served, completed_over_21: over } = result.outcome
  const latePercent = share(over, served)
  const lateDots = Math.round(latePercent)
  return <article className={'wait-population-card' + (selected ? ' is-selected' : '')} aria-label={result.plan.label}>
    <div className="wait-population-median">
      <span className="wait-plan-role">{selected ? 'Selected plan' : 'Comparison'}</span>
      <h3>{result.plan.label}</h3>
      <p><strong>{median === null ? 'Unavailable' : number.format(median) + ' days'}</strong> Median completed wait</p>
    </div>
    {revealed && <div className="wait-population-reveal">
      {served > 0 ? <>
        <svg className="wait-population" viewBox="0 0 288 82" aria-hidden="true" focusable="false">
          {Array.from({ length: POPULATION_SIZE }, (_, index) => {
            const x = 11 + Math.floor(index / 5) * 14
            const y = 11 + (index % 5) * 15
            return <circle key={index} className={index >= POPULATION_SIZE - lateDots ? 'late' : 'within'}
              cx={x} cy={y} r="4.9" style={{
                '--dot-x': (144 - x) * .52 + 'px', '--dot-y': (41 - y) * .67 + 'px', '--dot-delay': index % 10 * 16 + 'ms',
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

export function LongWaitTails({ reference, plan, onEvidence }: {
  reference: PlanResult; plan: PlanResult; onEvidence: () => void
}) {
  const [revealed, setRevealed] = useState(false)
  const difference = share(plan.outcome.completed_over_21, plan.outcome.served) -
    share(reference.outcome.completed_over_21, reference.outcome.served)
  const measured = plan.outcome.served > 0 && reference.outcome.served > 0 && Math.abs(difference) >= .05
  return <section className="card wait-tail outcome-story" aria-label="Long-wait distribution">
    <div className="card-top">
      <div><div className="section-marker"><Clock3 size={20} /><h2>{revealed ? 'Who waits past three weeks?' : 'Compare the median waits'}</h2></div>
        <p className="subtle">{revealed ? 'Modeled completed visits across the full horizon, normalized to 100 dots per plan.' :
          'Modeled completed visits across the full horizon.'}</p></div>
      <button className="text-button chart-proof" onClick={onEvidence}><ReceiptText size={16} /> Proof</button>
    </div>
    <div className="wait-population-pair">
      <CompletedPopulation result={reference} revealed={revealed} />
      <CompletedPopulation result={plan} selected revealed={revealed} />
    </div>
    <div className="outcome-choice">
      <button className={'button ' + (revealed ? 'secondary' : 'primary')} type="button" aria-expanded={revealed}
        onClick={() => setRevealed(!revealed)}>
        {revealed ? 'Show medians only' : 'Reveal student outcomes'} {!revealed && <ArrowDown size={16} />}
      </button>
      {!revealed && <span>Compare the share of completed visits that took over 21 days.</span>}
    </div>
    {revealed && <>
    <div className="wait-legend"><span><i /> Within 21 days</span><span><i /> Over 21 days</span></div>
    {measured && <p className="wait-gap">The selected plan had a <strong>{number.format(Math.abs(difference))} percentage-point
      {difference < 0 ? ' lower' : ' higher'}</strong> share of completed visits over 21 days.</p>}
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
