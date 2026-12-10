# Competition demonstration

Aim for a five-to-six-minute product walkthrough inside the ten-minute competition slot. Start at 1920 × 1080 when sharing a screen. The local app runs at [127.0.0.1:8000](http://127.0.0.1:8000/).

| Walkthrough | Show |
| --- | --- |
| 0:00–0:40 | Establish the challenge with +40% referrals, 12 fragmented departments and a typical three-week wait. Name the leader's decision. |
| 0:40–1:30 | Ask why first appointments take so long. Show the completed investigation steps, changing charts and a receipt for the historical 21-day median. |
| 1:30–2:15 | Select **Try a 20-day goal**, then **Compare interventions**. Confirm eight weeks, ₹2,00,000 and no permanent hiring. Temporary staffing remains available. |
| 2:15–2:55 | Click **Explore Futures**, then **Expand lab**. Use **Replay** to start again in the expanded view. The seven stages take about 13 seconds. Under 20% higher demand, point out how the no-action queue grows and the slot-recovery queue falls. |
| 2:55–4:05 | Open **CrashTest** and choose **Compare expedited intake**. The whole-horizon medians are 21.4 and 21.1 days. The reveal shows 54.2% of completed visits over 21 days with expedited intake, compared with 45.9% with slot recovery. The average counts are 739.6 of 1,364.5 and 622.0 of 1,355.1. Open **Cohort proof** for department-level evidence. |
| 4:05–5:25 | Open the **Decision brief**. Show the observed 21-day median, the 37.4-day no-action projection and the 18.5-day projection with slot recovery. Review what passed, then draft and approve the plan locally. Point out the owner, review date and awaiting-data state. |
| 5:25–5:45 | Close with the decision the lead can make. Use the fragile case during questions if the panel wants to see the system challenge a target. |

## Reproducible comparisons

Use the 12 October–6 December 2026 history, eight weeks, ₹2,00,000, no permanent hiring, the resilience objective and seed 74. Keep four samples per scenario. **Demo controls** can start a fresh session for each rehearsal or select the local analyst on a machine with a provider configured.

- **Prepared 20-day goal.** With Standard, Normal and Demand +20%, the 158-run comparison qualified four temporary staff plus slot recovery at a modeled ₹1,92,250. The guarded target was reached in four of four normal samples and three of four higher-demand samples. The modeled final-period median was 18.5 days versus 37.4 with no action. Average pending referrals were 390.8 versus 923.6.
- **Infeasible under the tested conditions.** Set 10 days. In **Advanced settings**, select Deep and all five named scenarios. The bounded benchmark tested 118 interventions in 2,395 runs. No option qualified. The closest tested mean final-period median was 22.6 days. The comparison identifies feasible combinations outside its execution budget.

The historical median uses completed visits from the source records. The future medians average the final four weeks' medians across the matched futures. The lab particles represent the modeled queue and completion proportions. CrashTest's two populations each use 100 dots, rounded to the nearest percent. Its printed percentages use average counts and the completed-visit totals. Pending referrals use their own denominator.

If the provider or internet is unavailable, use the offline analyst from **Demo controls**. The starter prompts, receipts, simulation and approval all work on loopback. **Skip animation** moves directly to the verdict. Reduced-motion users can navigate individual stages without automatic playback.

The captioned emergency recording is saved locally in `.afterif/final-presentation/AfterIF-Walkthrough.mp4`. Fresh screenshots are in the `screenshots` and `laptop` folders beside it.
