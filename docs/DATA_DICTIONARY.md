# Synthetic records and metrics

Seed 74 is fixed to a reporting snapshot of 6 December 2026, the last complete week before the competition work. Twenty-four published weeks start on 22 June, with a four-week warm-up for open referral ages. The generator uses an uneven intake series totaling 800 and 1,120 in the most recent equal eight-week windows.

Twelve invented source units use three source shapes with unique source references. They map to common department and referral records. The historical routine pool uses five counsellors, five 30-minute weekday appointments per clinician, variable intake delays by department, and nine synthetic calendar days between readiness and earliest slot access. Appointments record attendance, no-show, advance cancellation or late cancellation. Some processing events are missing by construction. The generator marks valid withdrawals and keeps the original dates when a referral retries.

| Metric | Population and calculation |
| --- | --- |
| Referrals and growth | Unique in-window requests. Compare the immediately preceding window of equal length within the published history. Zero prior volume leaves growth undefined. |
| First wait | Original request to first attended visit in the selected window. Report median, mean, P90 and counts over 21 calendar days. P90 uses linear interpolation on the sorted values. |
| Backlog | Referrals open at the period end. Reconcile opening backlog plus intake minus first attendance and recorded withdrawals. Pending age has its own distribution. |
| Throughput | First appointments attended in-window, counted once per referral. |
| Capacity | Shared routine schedule. Utilization is attended slot minutes divided by available minutes. No-show rate uses scheduled appointments. Unused slots include no-shows, cancellations and unallocated time. |
| Potential slot recovery | Advance cancellations visible before the slot day. Timing, eligible students and availability determine actual recovery. |
| Intake time | Median inter-stage time among timestamp-complete, ordered intake records. Missingness excludes referrals that have yet to reach the measured stage. |
| Funnel | Follow one intake cohort from receipt through ready, booked and attended at period end. Withdrawal and open backlog have separate counts. |
| Department checks | Compare source departments in the same routine appointment pool. Grouped wait and equity measurements require at least ten completed observations. |

The default synthetic window is 12 October–6 December 2026. It has 1,120 new referrals, 812 first visits, a 21-day median first wait, a 25-day P90, and 516 pending referrals, 108 of which are over 21 days old. There are 188 unused slots among 1,000 scheduled, including 71 possible advance cancellations. Of 1,009 referrals that reached ready, 24 have a missing processing timestamp.

Cohort suppression limits small cells in the synthetic UI. Overlapping queries can still permit differencing. Applying these techniques to real records would require an approved disclosure policy, contextual privacy review, and access controls.
