# AFTERIF Signals · Team 74, Track 05

## Implementation plan

Starting point is checkpoint/pre-proactive (f0c935e). The local demo has 24 published weeks, earlier opening referrals, three source schema families and one shared routine appointment pool. GitHub run 48940358089 reported 393 px document width at the 390 px long-wait comparison.

1. Derive a ranked briefing from two equal eight-week windows. Reuse Analytics receipts and chronological demand backtesting. Reconcile the queue, validate cohorts and test historical cutoffs before adding presentation motion.
2. Make Signals the home view. Connect evidence, scoped analyst questions and editable preventive goals to existing workflows.
3. Add a locally persisted institution profile, validate the SQLite demo and replay the completed analysis with the shared campus and measured channels.
4. Reuse paired simulation futures for timing and demand tests where comparable. Keep qualification, active durations and cost assumptions visible.
5. Repair narrow-screen wrapping. Verify backend, production build and browser journeys, review recordings in ignored .afterif storage and record executed checks in VALIDATION.md. Push the isolated branch and check Actions.

## Review policy

The policy in backend/app/signals.py compares consecutive eight-week windows ending on the evaluation day. The last 16 of 24 published weeks drive the current review. Earlier open referrals retain their original dates. A review requires ten arrivals, visits, pending referrals and scheduled slots per week. Suppressed cells stay unavailable. The source manifest uses local ledger, form and referral reference prefixes. Source counts describe published intake and exclude the opening queue.

| Finding | Operational test |
| --- | --- |
| Demand | Growth of at least 15% with at least six weeks above the earlier mean. Acceleration requires four-week growth at least ten percentage points above the larger of zero and the previous growth rate. A spike exceeds the preceding eight-week median by both 25% and three median absolute deviations. |
| Flow | At least six weeks of queue growth and at least 30 extra pending referrals. Reconcile opening plus arrivals less first visits and withdrawals with closing stock in both periods. |
| Waiting | Median or P90 completed wait or P90 pending age rises by three days, or the share pending over 21 days rises by five points. A median movement within one day flags hidden deterioration. Count ages 14–21 separately. |
| Pathway | Require 80% complete, ordered completed pathways per period. Compare medians of four consecutive transitions. Retain the largest increase of at least two days. The first booking precedes any requeues. |
| Source | Compare median receipt-to-ready days among completed pathways. Require ten valid paths per source per period and three eligible sources. Group sources at least two days above the median source. All use the shared pool. |
| Recovery | At least 4% of available slots cancelled before the service date, recurring in at least six weeks. Potential reuse depends on notice and availability. |
| Interruptions | At least two extra no-shows per 100 bookings, withdrawals per 100 arrivals or referrals with repeated requeues per 100 arrivals. Flows in a window can include earlier referrals. |
| Compound | Reconciled growth with rising demand or deteriorating waits. Group components under the priority finding and retain their rules and receipts. Show reuse separately as an actionable opportunity. |

Ranking uses operational scope and urgency. A compound finding precedes sustained queue growth, waits, demand, handoffs, interruptions, source differences and reuse. Coverage and persistence are gates. These are illustrative leadership review thresholds. No clinical inference enters the service rules.

## Outlook and decisions

The demand forecast compares four chronological one-step holdouts using the existing last-count, four-week mean and eight-week trend models. The trend needs a greater than 5% improvement over both baselines. A four-week stock projection uses mean observed exits and flags the first weekly close reaching a rounded 20% increase. One-step error describes prior demand forecast performance. Actual future outcomes are unavailable.

Suggested goals use a one-day median improvement, a 21-day P90 for waiting concerns or holding the queue at its current size for demand and flow. Recovery and intake start with hiring excluded. Leadership can edit all inputs before testing. The local institution profile is presentation context. The analysis always covers the Alderbridge demo and source-specific goals retain a shared appointment pool.

The Intervention Window reuses a selected plan, seed sequence and horizon. It applies zero, one or two extra weeks before each component's activation and omits delays without a fully active week. Expedited work can affect remaining intake from activation onward. The budget holds the full commitment fixed. Delays reduce active duration and count against the lead deadline. Each timing row reports Demand +20%. For sensitivity the app samples normal, +10%, +20%, +30% and +40% separately. Matching seeds across levels allow arrivals and cohort mix to change with demand. Within each condition all plans share identical sampled inputs. Normal plus each stress must pass the screening and independent checks. The normal-only row reports its applicable checks. These diagnostics leave the original plan and human approval record intact.
