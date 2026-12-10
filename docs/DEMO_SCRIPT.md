# Competition demonstration

Aim for a five-to-six-minute product walkthrough inside the ten-minute competition slot. Start at 1920 × 1080 when sharing a screen. The local app runs at [127.0.0.1:8000](http://127.0.0.1:8000/).

| Walkthrough | Show |
| --- | --- |
| 0:00–0:40 | Establish the challenge with +40% referrals, 12 fragmented departments and a typical three-week wait. Name the leader's decision. |
| 0:40–1:30 | Ask why first appointments take so long. Show the completed investigation steps, changing charts and a receipt for the historical 21-day median. |
| 1:30–2:15 | Select **Try a 25-day goal**, then **Compare interventions**. Confirm eight weeks, ₹2,00,000 and no permanent hiring. |
| 2:15–2:55 | Click **Explore Futures**. Watch the shared campus branch, then point to the modeled queue under +20% demand. The playback is about 11 seconds. |
| 2:55–4:05 | Open **CrashTest**. In **Compare tail with**, select **4 temporary staff + Expedited intake**. Over eight weeks, the modeled medians are 21.4 days with expedited intake and 21.1 with slot recovery. Show that an average of 739.6 completed first visits exceeded three weeks with expedited intake, compared with 622.0 with slot recovery. Open the cohort proof to show a department-level comparison. |
| 4:05–5:25 | Open the **Decision brief**. Show the modeled improvement against no action and explain which checks passed. Draft and approve the plan locally. Point out who reviews the result and the awaiting-data state. |
| 5:25–5:45 | Close with the decision the lead can make. Use the fragile case during questions if the panel wants to see the system challenge a target. |

## Reproducible comparisons

Use the 12 October–6 December 2026 history, eight weeks, ₹2,00,000, no permanent hiring, the resilience objective and seed 74. Keep four samples per scenario. **Demo controls** can start a fresh session for each rehearsal or select the local analyst on a machine with a provider configured.

- **Achievable.** Use a 25-day median with Standard, Normal and Demand +20%. The 158-run comparison selected four temporary staff and slot recovery at a modeled ₹1,92,250. Its mean final-period median was 18.5 days versus 37.4 with no action across the same futures. Average pending referrals were 390.8 versus 923.6.
- **Infeasible under the tested conditions.** Set 10 days. In **Advanced settings**, select Deep and all five named scenarios. The bounded benchmark tested 118 interventions in 2,395 runs. No option qualified. The closest tested mean final-period median was 22.6 days. The comparison identifies feasible combinations outside its execution budget.

Compare each modeled result with its own no-action baseline. The historical 21-day snapshot uses a completed-visit measurement in the source records. The agent dots are representative. Branch queues, scenario outcomes and screening reasons come from model results. Actual job progress appears separately from playback.

If the provider or internet is unavailable, use the offline analyst from **Demo controls**. The starter prompts, receipt, simulation and approval all work on loopback. **Skip animation** moves directly to the verdict. Reduced-motion users can navigate individual stages without automatic playback. The browser rehearsal can capture each stage into AFTERIF_CAPTURE_DIR for a recorded visual fallback.

Optional tail illustration. A toy distribution with 80 waits of 10 days and 20 waits of 30 days has a 14-day mean and 20 waits over 21 days. A distribution with 50 waits of 10 days and 50 waits of 18 days also has a 14-day mean, with zero waits over 21 days.
