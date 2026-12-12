import type { Signal, Plan, Goal } from '../types'

const options = {
  staff: ['Add temporary counsellors', 'Extra appointment hours could help the service see more students.'],
  reuse: ['Reuse cancelled appointments', 'Offer some appointments cancelled in advance to people already waiting.'],
  combined: ['Try staffing and rebooking together', 'Compare adding appointments and making better use of the existing schedule.'],
  intake: ['Process support requests faster', 'Shorten the time before a request is ready for booking.'],
  handoff: ['Review how requests are passed on', 'Ask the source teams where requests wait for checks or information.'],
  booking: ['Review how ready requests get booked', 'Check the handoff to scheduling and whether available times suit students.'],
  list: ['Offer a cancellation waitlist', 'Ask waiting students whether they want to hear about an earlier appointment.'],
  contact: ['Check how students are contacted', 'Review reminders, appointment choices and ways to rebook.'],
} as const
export type Solution = keyof typeof options
export const solution = (key: Solution) => options[key]
export const modeled = (key: Solution) => ['staff','reuse','combined','intake'].includes(key)
export function solutions(s: Signal): Solution[] {
  if (s.id === 'source') return ['handoff','intake']
  if (s.id === 'intake') {
    if (s.measures[0].label === 'Ready to booking') return ['booking','reuse']
    if (s.measures[0].label === 'Booking to first visit') return ['contact','reuse']
    return ['handoff','intake']
  }
  if (s.id === 'capacity') return ['list','contact','reuse']
  if (s.id === 'access') return ['contact','list','reuse']
  return ['staff','reuse','combined']
}
export function matches(plan: Plan, key: Solution) {
  if (key === 'intake') return plan.expedite_intake && !plan.temporary_staff && !plan.recover_slots
  if (key === 'reuse') return plan.recover_slots && !plan.temporary_staff && !plan.expedite_intake
  return (key === 'staff' || key === 'combined') && !!plan.temporary_staff &&
    !plan.expedite_intake && plan.recover_slots === (key === 'combined')
}
export function goalReason(goal: Goal | null) {
  if (!goal) return 'Choose a service goal before testing.'
  const aims = { median_first_wait_days: 'bring the typical completed wait down to', p90_wait_days: 'help nine in ten completed first visits happen within',
    backlog_end: 'keep the number still waiting at or below', overdue_rate: 'limit the share still waiting over three weeks to' }
  const unit = goal.metric === 'backlog_end' ? ' referrals' : goal.metric === 'overdue_rate' ? '%' : ' days'
  const reason = {
    median_first_wait_days: 'This goal uses the typical wait for a first visit in the selected records.',
    p90_wait_days: 'This goal focuses on students who waited longest for a first visit.',
    backlog_end: 'This would keep the waiting list from growing beyond its measured size.',
    overdue_rate: 'This tracks students who are already waiting more than three weeks.',
  }
  return 'Suggested goal over ' + goal.horizon_weeks + ' weeks: ' + aims[goal.metric] + ' ' + goal.value + unit + '. ' + reason[goal.metric]
}
