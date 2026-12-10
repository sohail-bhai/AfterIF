import { Clock3, ReceiptText } from 'lucide-react'
import { number } from '../api'
import type { Outcome } from '../types'

function WaitLane({ label, long, total }: { label: string; long: number; total: number }) {
  return <div className="wait-lane">
    <span>{label}</span>
    <div className="wait-bar" aria-hidden="true">
      <i style={{ inlineSize: (total > 0 ? Math.min(100, long / total * 100) : 0) + '%' }} />
    </div>
    <b>{total > 0 ? number.format(long) + ' / ' + number.format(total) : 'No referrals'}</b>
  </div>
}

export function LongWaitTails({ reference, referenceLabel, plan, onEvidence }: {
  reference: Outcome; referenceLabel: string; plan: Outcome; onEvidence: () => void
}) {
  return <section className="card wait-tail" aria-label="Long-wait distribution">
    <div className="card-top">
      <div><div className="section-marker"><Clock3 size={18} /><h2>Who still waits past three weeks?</h2></div>
        <p className="subtle">Average counts across matched futures. Completed waits and pending ages use separate totals.</p></div>
      <button className="text-button chart-proof" onClick={onEvidence}><ReceiptText size={16} /> Proof</button>
    </div>
    <div className="wait-tail-pairs">
      <div><h3>Completed visits</h3>
        <WaitLane label={referenceLabel} long={reference.completed_over_21} total={reference.served} />
        <WaitLane label="Selected plan" long={plan.completed_over_21} total={plan.served} />
      </div>
      <div><h3>Still pending at the end</h3>
        <WaitLane label={referenceLabel} long={reference.pending_over_21} total={reference.pending} />
        <WaitLane label="Selected plan" long={plan.pending_over_21} total={plan.pending} />
      </div>
    </div>
    <div className="wait-legend"><span><i /> Within 21 days</span><span><i /> Over 21 days</span></div>
  </section>
}
