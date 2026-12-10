# Simulation model

The numeric model represents a single shared university pool for routine first appointments. It uses a versioned database snapshot and a daily event queue. Ticket readiness comes from observed synthetic administrative lags plus the modeled scheduling lead. The oldest eligible ticket takes a slot. Some synthetic tickets are unavailable on a particular weekday. Unsuccessful appointments return to the queue with their original referral age.

## Inputs and interventions

Use up to eight weeks of historical demand, scheduled slot profiles, lag samples and booked appointment outcomes. Keep the opening queue from observed records. The preview uses one paired future with rounded recent daily arrivals. Deep runs use nonnegative rounded arrival variation with a scale of the square root of expected daily demand. Paired plans share arrivals, roster changes and deterministic ticket/attempt random draws.

| Action | Discrete scope | Timing and modeled cost |
| --- | --- | --- |
| Temporary staff | 0–4 people, up to five extra routine weekday slots per person per day | Week two or three. ₹6,000 activation and ₹5,500 per active week per person |
| Expedite intake | Off, 20%, 45% or 55% reduction, rounded to calendar days | Week one. ₹9,500, ₹18,000 or ₹26,500 |
| Recover slots | Off, 25%, 50% or 75% of eligible advance cancellations, subject to a ready and available replacement | Week two. Activation of ₹6,000, ₹9,000 or ₹15,000 plus ₹500, ₹750 or ₹1,200 per active week |

Full shocks replay +20% demand, a +35% exam-period spike, two unavailable staff, and combined staff and demand stress. The custom scenario accepts a persistent demand increase and staff outage. The shared roster still serves all departments when a goal uses a filtered reporting cohort. The model keeps future withdrawals at zero and excludes urgent and follow-up schedules.

## Comparison and review

Quick and Standard use 20 combinations including no action. Deep uses 144, combining the three action dimensions with a week-two or week-three temporary start. Static filtering covers cost, hiring, staffing cap, lead and horizon. Deep spreads a bounded selection across feasible plan costs when the request or 2,400-run ceiling limits coverage. The result shows what was excluded, tested and left untested.

The ranking offers resilience, lowest qualifying cost, best target outcome or fewest added scheduled slots. Qualifying options come first. A separate closest tested outcome stays available when no candidate qualifies. The top two screening options and no action receive one additional independently seeded paired future per selected scenario. The approval gates use both screening and independent results. Target-hit fractions describe sampled modeled futures.

- **Effectiveness** requires at least 60% of reference runs to meet the target and service floor. A passing run completes at least 65% of initial plus new in-scope work, has no additional backlog, and stays within two percentage points of baseline completion.
- **Feasibility** covers budget, staffing and start time. The catalogue adds no overtime and includes temporary positions only.
- **Equity** uses paired source department outcomes. Maximum allowed changes are +3 days P90, an 8-point completion drop, and an 8-point rise in overdue share. Each pair needs ten completed waits on both sides.
- **Resilience** requires normal conditions plus at least one stress scenario, each with 60% guarded attainment. Where this scope is unavailable, the check is shown as unassessed.
- **Evidence** remains unassessed for real-world efficacy. A local approval records the demo review.

Wait targets use the final four weeks of completed appointments, or the full horizon for shorter plans. Full-horizon mean, median, P90, long waits, pending ages and workload completion appear alongside the target. The pending overdue share divides overdue pending referrals by opening plus incoming in-scope referrals. The displayed P10–P90 band summarizes sampled per-run final medians.

Weekly queue points come from actual simulated opening referrals, weekly arrivals and first appointments served. The final week reconciles to pending referrals. Scenario charts use matched inputs and display empirical P10 and P90 when multiple samples are available. Added capacity is scheduled routine slots per week versus paired no action, distinct from completed appointments. CrashTest compares median and P90 with a tested alternative and reports cohort P90 only where matched data meet the sample rule.

Rewind uses ceil(weekly arrivals + (opening backlog − target backlog) ÷ horizon), rounded no lower than zero. With 300 pending, 140 weekly arrivals, a target of 100 and eight weeks, the toy result is 165 first visits per week. This arithmetic assumes steady flows. Wait goals use simulated visits and completion safeguards.

The model currently has one pool, a synthetic day-level availability rule, and simplified early-cancellation timing. Real use would require schedule and demand calibration, student and staff input, privacy review, and explicit separation of externally managed clinical priorities.
