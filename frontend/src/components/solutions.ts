import { number, printDate } from '../api'
import type { Goal, GoalMetric, Outcome, Plan, PlanFocus, PlanResult, ScenarioName, Signal, Simulation } from '../types'

/** The tested conditions, worded the same way on every planning screen. */
export const SCENARIO_LABEL: Record<ScenarioName, string> = {
  normal: 'Normal conditions', high_demand: 'Demand +20%', exams: 'Exam-period spike',
  staff_shortage: 'Two staff unavailable', combined: 'Combined demand and staffing shock', custom: 'Custom stress',
}

/**
 * The possible operational solutions. Each one states the action, what it means, the mechanism,
 * the plan level the model can test, and the measured evidence that made the finding appear.
 */
export type SolutionKey = 'staff' | 'reuse' | 'combined' | 'intake' | 'handoff' | 'booking' | 'list' | 'contact'
export type Solution = SolutionKey
export type SolutionInfo = {
  action: string
  headline: string
  meaning: string
  mechanism: [string, string, string]
  focus?: PlanFocus
  metric: GoalMetric
  reads: string[]
  cost?: string
  caveat?: string
  investigation?: string
  /** The solution needs temporary counsellors, so the leader chooses how many. */
  staff?: boolean
  /** Supported setting the standard catalogue tests, shown before the run. */
  setting?: string
  capacity?: string
  startNote?: string
}

const CATALOGUE: Record<SolutionKey, SolutionInfo> = {
  reuse: {
    action: 'Reuse cancelled appointments',
    headline: 'Make cancelled appointments useful again.',
    meaning: 'When a student cancels an appointment in advance, offer that slot to another eligible student who is already waiting.',
    mechanism: ['Appointment cancelled', 'Find an eligible waiting student', 'Reuse the slot'],
    focus: { temporary_staff: 0, expedite_intake: false, recover_slots: true },
    metric: 'median_first_wait_days',
    reads: ['Advance cancellations', 'Unused slots'],
    cost: '₹9,000 to start, then ₹750 for each active week (modeled).',
    caveat: 'Not every unused slot can be reused. Notice, eligibility and student availability decide how many cancellations can be refilled.',
    setting: 'The catalogue tests recovery of 50% of eligible advance cancellations. The 25% and 75% levels exist only in the wider search.',
    startNote: 'Recovery starts from week 2, after the scheduling team prepares the callback list.',
  },
  staff: {
    action: 'Add temporary counsellors',
    headline: 'Bring in appointment capacity while the backlog clears.',
    meaning: 'Hire temporary routine-appointment counsellors for the planning period. Each counsellor adds five weekday appointment slots.',
    mechanism: ['Temporary counsellors join', 'Each adds five weekday slots', 'More students reach a first appointment'],
    focus: { temporary_staff: 4, expedite_intake: false, recover_slots: false },
    metric: 'median_first_wait_days',
    reads: ['Still waiting', 'New referrals', 'Attended first visits'],
    cost: '₹6,000 to start for each counsellor, then ₹5,500 per active week (modeled).',
    caveat: 'Temporary staff need a permanent plan. The model assumes no permanent hiring and no overtime.',
    staff: true,
    capacity: 'Each temporary counsellor adds five routine appointment slots on each weekday.',
    startNote: 'Temporary counsellors can start from week 2, after recruitment.',
  },
  combined: {
    action: 'Try staffing and rebooking together',
    headline: 'Add capacity and recover unused slots together.',
    meaning: 'Hire temporary counsellors and also offer cancelled appointments to students who are already waiting.',
    mechanism: ['Temporary counsellors join', 'Cancelled slots are offered', 'More students reach a first appointment'],
    focus: { temporary_staff: 4, expedite_intake: false, recover_slots: true },
    metric: 'median_first_wait_days',
    reads: ['Still waiting', 'Advance cancellations'],
    cost: 'Both actions are charged at their modeled rates.',
    caveat: 'This combination costs more than either action alone. The budget check decides whether it can run.',
    staff: true,
    setting: 'Recovery of 50% of eligible advance cancellations.',
    capacity: 'Each temporary counsellor adds five routine appointment slots on each weekday.',
    startNote: 'Temporary counsellors can start from week 2. Recovery starts in the same week.',
  },
  intake: {
    action: 'Process support requests faster',
    headline: 'Help requests reach booking sooner.',
    meaning: 'Shorten the administrative steps between receiving a request and making it ready for booking, using the clinical schedule that already exists.',
    mechanism: ['Request received', 'Fewer administrative days', 'Ready for booking sooner'],
    focus: { temporary_staff: 0, expedite_intake: true, recover_slots: false },
    metric: 'p90_wait_days',
    reads: ['Ready to booking', 'Receipt to processing', 'Processing to ready'],
    cost: '₹18,000 once (modeled).',
    caveat: 'Faster intake adds no appointment slots. It can move more students into the waiting room sooner.',
    setting: 'The catalogue tests a 45% shorter administrative wait between receiving a request and making it ready for booking.',
    startNote: 'This change has no recruitment lead time.',
  },
  handoff: {
    action: 'Review how requests are passed on',
    headline: 'Find where requests lose days between teams.',
    meaning: 'Ask the source teams where a request waits for checks or more information before it reaches the shared appointment pool.',
    mechanism: ['Request checked', 'Information requested', 'Unclear waiting point'],
    metric: 'median_first_wait_days',
    reads: ['Engineering Advising', 'Financial Aid'],
    investigation: 'This is an operational investigation. The model cannot test a process change that has not been defined.',
  },
  booking: {
    action: 'Review how ready requests get booked',
    headline: 'Check the path from ready request to booked appointment.',
    meaning: 'Review the handoff to scheduling and whether the offered appointment times suit students.',
    mechanism: ['Request ready', 'Booking offered', 'First appointment booked'],
    metric: 'p90_wait_days',
    reads: ['Ready to booking'],
    investigation: 'This is an operational investigation. The model cannot test a booking change that has not been defined.',
  },
  list: {
    action: 'Offer a cancellation waitlist',
    headline: 'Ask waiting students who want an earlier appointment.',
    meaning: 'Ask waiting students whether they want to hear about an earlier appointment, so a cancelled slot can reach someone who wants it.',
    mechanism: ['Slot becomes free', 'Student wants it earlier', 'Contact is made'],
    metric: 'median_first_wait_days',
    reads: ['Advance cancellations'],
    investigation: 'This supports the slot-recovery test. On its own it is an operational task for the scheduling team.',
  },
  contact: {
    action: 'Check how students are contacted',
    headline: 'Review reminders, choices and ways to rebook.',
    meaning: 'Review reminders, appointment choices and the ways a student can rebook, because they decide how many booked slots are used.',
    mechanism: ['Appointment booked', 'Reminder sent', 'Student arrives or rebooks'],
    metric: 'overdue_rate',
    reads: ['No-shows', 'Unused slots'],
    investigation: 'This is an operational investigation. The model cannot test a contact change that has not been defined.',
  },
}

export const solution = (key: SolutionKey) => CATALOGUE[key]
export const modeled = (key: SolutionKey) => !!CATALOGUE[key].focus

const UNITS: Record<GoalMetric, string> = {
  median_first_wait_days: ' days',
  p90_wait_days: ' days',
  backlog_end: ' referrals',
  overdue_rate: '%',
}

/** Plain-language goal text. The metric name stays available for the evidence drawer. */
export const GOAL_PLAIN: Record<GoalMetric, { aim: string; meaning: string; unit: string }> = {
  median_first_wait_days: {
    aim: 'Reduce the typical completed first-appointment wait to',
    meaning: 'The typical wait is the middle completed wait. It is not a guarantee that every student is seen within the target.',
    unit: 'days',
  },
  p90_wait_days: {
    aim: 'Help nine in ten completed first appointments start within',
    meaning: 'This follows the students who waited longest, not the middle of the group.',
    unit: 'days',
  },
  backlog_end: {
    aim: 'Keep requests still waiting at or below',
    meaning: 'This counts students still waiting at the end of the test period.',
    unit: 'referrals',
  },
  overdue_rate: {
    aim: 'Limit the share of requests waiting over three weeks to',
    meaning: 'This share uses all requests in scope as its denominator.',
    unit: '%',
  },
}

export const goalUnit = (metric: GoalMetric) => UNITS[metric]

export function goalSentence(goal: Goal) {
  const plain = GOAL_PLAIN[goal.metric]
  return plain.aim + ' ' + goal.value + ' ' + plain.unit + ' within ' + goal.horizon_weeks + ' weeks'
}

/** Why the catalogue offers these solutions for this finding. */
export function solutions(s: Signal): SolutionKey[] {
  if (s.id === 'source') return ['handoff', 'intake']
  if (s.id === 'intake') {
    if (s.measures[0]?.label === 'Ready to booking') return ['booking', 'reuse']
    if (s.measures[0]?.label === 'Booking to first visit') return ['contact', 'reuse']
    return ['handoff', 'intake']
  }
  if (s.id === 'capacity') return ['reuse', 'list', 'contact']
  if (s.id === 'access') return ['contact', 'list', 'reuse']
  return ['combined', 'staff', 'reuse']
}

export function matches(plan: Plan, key: SolutionKey) {
  const focus = CATALOGUE[key].focus
  return !!focus && plan.temporary_staff === focus.temporary_staff &&
    plan.expedite_intake === focus.expedite_intake && plan.recover_slots === focus.recover_slots
}

export const STAFF_LEVELS = [1, 2, 3, 4] as const

/** The exact catalogue plan a selected solution asks the model to test. */
export function focusFor(key: SolutionKey, staff: number): PlanFocus | undefined {
  const focus = CATALOGUE[key].focus
  if (!focus) return undefined
  const exact: PlanFocus = { ...focus }
  // The screen advertises the standard catalogue intensity. Name it so a deep search cannot test
  // a different recovery or intake level that carries the same flags.
  if (focus.expedite_intake) exact.intake_reduction_pct = 45
  if (focus.recover_slots) exact.recovery_pct = 50
  if (!CATALOGUE[key].staff) return exact
  return { ...exact, temporary_staff: Math.min(4, Math.max(1, Math.round(staff) || 1)) }
}

export function planFor(key: SolutionKey, staff: number, plans: Plan[]): Plan | undefined {
  const focus = focusFor(key, staff)
  return focus ? plans.find((plan) => plan.temporary_staff === focus.temporary_staff &&
    plan.expedite_intake === focus.expedite_intake && plan.recover_slots === focus.recover_slots) : undefined
}

export type MeasureSource = {
  id: string
  title: string
  period: string
  scope: string
  evidence: string[]
}

export type Measure = { label: string; text: string; unit: string; source: MeasureSource }

/**
 * Reads the measurements the backend already returned for the finding.
 * Each measurement keeps the signal it came from, so the receipt, period and scope stay correct.
 * Nothing is estimated here: a missing measurement is simply left out.
 */
export function evidence(key: SolutionKey, signal: Signal | null, pool: Signal[] = []): Measure[] {
  const signals = signal ? [signal, ...pool.filter((item) => item.id !== signal.id)] : pool
  const found = (label: string) => {
    for (const item of signals) {
      const measure = item.measures.find((entry) => entry.label === label)
      if (measure) return { measure, item }
    }
    return undefined
  }
  return CATALOGUE[key].reads.flatMap((label) => {
    const hit = found(label)
    if (!hit) return []
    const { measure, item } = hit
    const shown = (value: number) => measure.unit === '%'
      ? number.format(Math.round(value * 10) / 10) + '%'
      : number.format(Math.round(value * 10) / 10) + measure.unit
    return [{
      label, unit: measure.unit,
      text: shown(measure.previous) + ' → ' + shown(measure.current),
      source: {
        id: item.id, title: item.title, scope: item.scope_label,
        period: printDate(item.context.scope.period.start) + '–' + printDate(item.context.scope.period.end, true),
        evidence: item.evidence_ids,
      },
    }]
  })
}

export type Verdict = 'qualifies' | 'promising' | 'insufficient' | 'not_tested' | 'incomplete'

export const VERDICT_LABEL: Record<Verdict, string> = {
  qualifies: 'Qualifies', promising: 'Promising but unreliable', insufficient: 'Insufficient improvement',
  not_tested: 'Not tested', incomplete: 'Incomplete',
}

export const ATTAINMENT_MINIMUM = 0.6

export const TARGET_OUTCOME: Record<GoalMetric, keyof Outcome> = {
  median_first_wait_days: 'final_four_week_median_days',
  p90_wait_days: 'final_four_week_p90_days',
  backlog_end: 'pending',
  overdue_rate: 'overdue_rate',
}

export function aggregateMeets(result: Simulation, plan: PlanResult) {
  const measured = plan.outcome[TARGET_OUTCOME[result.target.metric]]
  return measured !== null && measured <= result.target.value
}

export function verdictFor(result: { run_meta: { status: string } }, plan: { eligible: boolean } | undefined,
  aggregateMeets: boolean): Verdict {
  if (result.run_meta.status !== 'complete') return 'incomplete'
  if (!plan) return 'not_tested'
  if (plan.eligible) return 'qualifies'
  return aggregateMeets ? 'promising' : 'insufficient'
}

export function goalReason(goal: Goal | null) {
  if (!goal) return 'The suggested service goal appears here once the finding is open.'
  return 'Suggested service goal over ' + goal.horizon_weeks + ' weeks: ' + goalSentence(goal) + '. ' +
    GOAL_PLAIN[goal.metric].meaning
}
