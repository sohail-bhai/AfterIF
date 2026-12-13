# Validation · 13 December 2026

## Final release candidate verification

Worked on `feat/journey-audit` from `08b1b27`. Resolved five remaining audit issues, performed visual inspection across desktop, laptop and mobile viewports, and ran the full synthetic demo journey on a fresh isolated SQLite database (`alderbridge-74-v1` / `routine-queue-v2`).

Confirmed and fixed:

1. **Focused challenge continuity.** Focused quick challenges (`+40%` demand, `2 staff unavailable`, `-25%` budget cut), exclusion recovery actions, and manual edits to active constraints/assumptions now pass linked challenge context in `Futures.tsx` and `DecisionChallenge.tsx`. While testing or when the revised intervention is statically excluded (`Not tested`), the original result remains visible and marked `Historical result` with drafting disabled, and excluded historical panels hide duplicate recovery buttons.
2. **Unlimited-budget consistency.** Removed `DEFAULT_BUDGET` substitution from `backend/app/simulation/rescue.py`, updated `RescueOptions.effective_budget_inr` (`int | None`) in `contracts.py`, `docs/API_CONTRACT.md` and `frontend/src/types.ts`, removed the HTML5 `required` attribute from `PlanningPanel.tsx`, prevented `"no budget cap"` from parsing as `₹0` in `planner.py`, and fixed `DecisionTools.tsx`, `DecisionFrontier.tsx`, `DecisionBrief.tsx` and `Futures.tsx` so empty budget means `No cap` (`null`), `0` means `₹0` funding, and budget charts/challenges distinguish both.
3. **Decision trail edge cases.** `trail.ts`, `TrailOutcome.tsx` and `Futures.tsx` now record runs with zero tested candidates (`not_tested` / `incomplete`) alongside exclusion reasons and modeled cost, retain original intervention and originating problem across submissions and post-refresh job completions without clobbering results, deduplicate by result ID up to the stated 12-test browser-tab limit, populate custom stress parameters on `ScenarioResult` (`compare.py`), and warn on custom stress, sampling count, search depth, seed and staffing-rule differences.
4. **Analyst and back-navigation continuity.** `App.tsx` and `SignalsWorkspace.tsx` isolate workspace question source state so asking a contextual question no longer overwrites an active focused plan/assumption context or clears direct solution state, and `Back to Signals` restores the originating signal's `"What can we do about it?"` dialog.
5. **Incomplete-result language and verdict parity.** Aligned all five verdicts (`qualifies`, `promising`, `insufficient`, `not_tested`, `incomplete`) in `solutions.ts` and `SolutionJourney.tsx` so incomplete runs report partial/unconfirmed attainment honestly without claiming the goal was reached.
6. **Visual and answer-visibility review.** Inspected all 13 stages across `1440 × 900`, `1366 × 768` and `390 × 844` on the production bundle (`frontend/dist`) with zero console/page errors, zero external requests and zero horizontal page overflow. Fixed a missing space (`over8 weeks` -> `over 8 weeks`), mobile `.solution-origin` wrapping, duplicate action links inside `.retained-historical`, and auto-scrolled/focused `.solution-outcome` / `.solution-excluded` on focused completion so the answer card lands at `y ≈ 151–159 px` instead of below the fold (`483–676 px`).

Checks run after all code and CSS changes:

| Check | Result |
| --- | --- |
| Ruff (`python -m ruff check backend`) | Passed (`All checks passed!`). |
| Backend `pytest` | 57 passed in 36.35 s (1 existing Starlette `httpx` TestClient deprecation warning). |
| TypeScript & Vite production build (`npm run build`) | Passed (`tsc --noEmit && vite build`). |
| Playwright Edge suite (`npx playwright test`) | 49 passed in 3.5 m across all spec files (`competition`, `decision-challenge`, `interactive-campus`, `investigation-chart`, `reports`, `signals`, `solution-journey`, `vite-proxy`, `workspace`). |
| Fresh isolated DB demo walkthrough (`1440 × 900`, `1366 × 768`, `390 × 844`) | Passed with video capture (`.webm`), zero console/page errors and zero external requests. Recorded `Reuse cancelled appointments` = `Insufficient improvement` (`37.4 -> 36.6` days, `₹14,250`), `4 temporary staff` = `Promising but unreliable` (`37.4 -> 19.3` days, `₹1,78,000`, `62.5%` attainment), `4 temporary staff + Reuse cancelled appointments` = `Qualifies` (`37.4 -> 18.5` days, `₹1,92,250`, `87.5%` attainment; delaying 1 week increases waiting referrals by `+82` to `514`), budget cut to `₹1,50,000` excluded (`Not tested`, original card retained as `Historical result`), Decision Rescue from `₹1,85,000` recovered at `₹1,92,250`, and local approval (`dec-8be4d52aadcc45578998b066916f605e`) persisted across reload. |

Known scope limits: visual inspection and end-to-end walkthroughs were performed by the implementer rather than unfamiliar participants; optional external LLM calls were exercised offline/via deterministic fallbacks and mocked API tests; Playwright ran in Microsoft Edge only.

## Final journey stabilization

Worked on `feat/journey-audit` from `a807ff9`. Corrected and checked:

1. **Earlier tests keep their own context.** The trail no longer restores a result into the active screen. `Reopen` opens a read-only earlier-test panel with the recorded finding, solution, goal, budget, staffing rule, counsellor count, conditions, department scope, start week, horizon, dataset, model, result ID and verdict. Drafting and approval are not offered there.
2. **Every submitted test enters the trail automatically** when it finishes, including broad and challenged runs. Entries are deduplicated by result ID. Switching solutions, changing settings, visiting another page or refreshing no longer removes a completed test. Quick previews are not added because they are not decision runs.
3. **The tested intensity matches the advertised one.** `PlanFocus` now accepts `recovery_pct`, `intake_reduction_pct` and an exact `plan_id`. The browser sends 50% recovery or 45% intake with a focused request, so a deep search cannot select another level with the same flags. New backend tests cover exact intensity, exact plan ID and the expanded levels (25/50/75 and 20/45/55). A browser test runs a focused deep search and checks the tested plan says 50%.
4. **Inputs and budget.** Empty budget now means no cap on the backend, not an illustrative ₹200,000 limit. The budget-cut action uses the exact 75% and is hidden when the cap is empty or zero. Goal, horizon, budget, seed and sample inputs are checked with specific messages before a run.
5. **Approval context.** The draft request sends the tested constraints. The server refuses a draft or approval when the result or decision used an earlier dataset. The decision record shows its dataset and model. Incomplete or ineligible plans still cannot be approved.
6. **Challenges keep the original result.** A challenged run no longer clears the result on screen; the revised result replaces it only when it arrives.
7. The decision trail shows the solution name, measured goal, modeled cost, verdict and a warning when a test used a different goal, horizon, scope, budget or condition set.

Checks: 53 backend tests, TypeScript, the production build and all 43 Edge browser tests passed. The new browser tests cover the reopened cancellation test after a staffing test, navigation away and back, the deep focused intensity, automatic trail entry and refresh. The screenshots at 1440 × 900, 1366 × 768 and 390 px were not recaptured after these changes.

## Journey persistence and shared planning panel

Worked on `feat/journey-audit` from `66a5841`. The planning screen now keeps two records in the browser tab: `afterif-planning-entry` holds the selected problem, solution, comparison mode and whether the planning screen was open; `afterif-planning-plan` holds the goal measure, goal value, horizon, planning budget, staffing rule and level, tested conditions, the decision trail and the last result.

A saved result is restored only when its own run used the dataset now loaded. The saved result and each trail entry compare `run_meta.dataset_version` with the current dataset version. A completed job whose result used another version is not applied. The problem, goal and budget still restore, so the leader can test again.

Both modes now render one `PlanningPanel`: the same measure, goal value, horizon, planning budget and staffing rule fields, the same labels, a tested-conditions line, one Advanced settings drawer and the same planning notes. The broad screen keeps its heading and **Explore possible futures** action. The focused screen keeps **See how much this could help**. The broad panel also shows the exact editing controls that the focused panel used, so the two screens no longer differ in what a leader can set.

Checks:

- TypeScript and the production Vite build passed.
- `tests/solution-journey.spec.ts` passed in Edge (9 tests), including three new persistence tests: a refresh restores the problem, solution, goal and budget and the earlier result; a stored result is dropped when the response reports another dataset version; a refresh restores the comparison mode and the earlier tests. The dataset case changed the intercepted `run_meta.dataset_version`; it does not prove behaviour against a real dataset update.
- The full Edge suite ran 40 tests and 39 passed. The one failure was a test still using the old `Hiring policy` label; after the selector changed to `Staffing rule`, that test passed in a separate run. The whole suite was not run again after that test-only change.
- The 390 px competition walkthrough passed in the full run and covers the unified panel, its Advanced settings and a preview. The shared panel was not separately reviewed on a phone.

Not checked: a real dataset replacement during a live session, and recovery or intake level controls, which remain open.

## Correctness audit and final journey

Began from `7d5cfd6` on `feat/solution-driven-journey`, kept it as `checkpoint/pre-audit` and worked on `feat/journey-audit`. Checked each audit finding in the running build before changing code.

Confirmed and fixed:

1. **Broad-search selection.** `Futures.tsx` selected a plan that matched the earlier solution whenever a solution was open, so a failed cancellation plan could outrank a qualifying combined plan. A broad run now uses the backend ranking, and only a focused run may select a plan by solution identity. A new test starts from the failed cancellation test, switches to the broad search and checks that 4 temporary staff + reuse is the primary decision and the earlier result stays in the trail.
2. **Stale approval.** The solution result had no stale guard on its draft action. `SolutionOutcome` now receives the stale flag, shows a warning and disables drafting until a new test finishes. `DecisionRequest` accepts the revised `constraints`; the server refuses a draft whose plan exceeds the revised budget (422) or needs staff the revised rule forbids (422), and refuses drafts from an unfinished comparison (409). Tested in `test_api.py` on a real qualifying run.
3. **Evidence provenance.** Supporting measurements now keep their own signal ID, title, scope label, reporting period and receipt. Each row has a Record button that opens that exact evidence. Decimal values keep one decimal place.
4. **Result language.** The verdict is now one of Qualifies, Promising but unreliable, Insufficient improvement, Not tested or Incomplete. The goal line says whether the average projection reaches the goal and lists the conditions that fell below 60% attainment. Seed, samples and model version moved into a "How this test was run" drawer. The earlier-test comparison uses the earlier goal's own unit.
5. **Solution settings.** Temporary staffing has a 1–4 counsellor control. The catalogue endpoint returns the exact plan for the current horizon, so the screen shows the true modeled cost and start week before the test. The screen states the recovery percentage (50%), the intake reduction (45%), added capacity and start assumptions. Deep search keeps the earliest supported start variant for the chosen staffing count; a new backend test covers that choice.
6. **Answer first, trail, and challenge text.** The verdict now sits above the campus playback. Completed focused tests are kept in a decision trail with their verdict and can be reopened. The +20% demand note only appears when that condition is in the test. Preview-only buttons moved into Advanced settings.

Still open after this pass: the wider recovery and intake level controls. Journey persistence and the shared planning panel were completed in the later section above.

Checks: 50 backend tests, TypeScript, the production build and all 37 browser tests passed in Edge. Screens reviewed at 1440 × 900 and 1366 × 768 in `.afterif/review` (`21`–`26`). This is still an implementer review; no first-time user tested the build.

## Solution-driven journey

Started from `280d934` on `feat/guided-decision-journey` after confirming it was four commits ahead of `main` and level with `origin`. Preserved it as `checkpoint/pre-solution-journey` and worked on `feat/solution-driven-journey`.

Recorded the broken experience first: selecting **Reuse cancelled appointments** opened **Set a goal and limits**, a broad comparison request with only a small banner naming the solution.

The corrected walkthrough ran on the local API and the Vite dev server, then on the production build served by the local server. Journey A opened the capacity finding, selected cancellation recovery, confirmed the headline, the three-step mechanism, the measured 57 → 71 advance cancellations and 204 → 188 unused slots, ran the test and read the honest failure: 37.4 → 36.6 typical days and 923.6 → 900.8 requests still waiting. Journey B selected temporary staffing from the lead finding, changed the staffing rule to allow temporary cover, and read 37.4 → 19.3 typical days, 923.6 → 406.8 still waiting and 1,000 → 1,700 offered slots, with the demand check failing. Its timing comparison reported 464, 547, 629 and 1,040 modeled closing referrals for start as planned, one week later, two weeks later and no action. Journey C ran **Compare all solutions** and qualified 4 temporary staff + reuse at ₹1,92,250.

Checks: all 48 backend tests passed, including three new scoped-comparison tests that prove the focused run reuses the broad run's paired futures and baseline, and that a statically excluded focus returns reasons instead of a fabricated plan. TypeScript and the Vite production build passed. The full Playwright suite passed in Edge (35 tests), including four new solution-journey tests for the selected-solution screen, the staffing mechanism and timing, the broad search, and clearing a result when the solution changes.

Reviewed the 11 captured screens at 1440 × 900 in `.afterif/review`. Fixed three issues the screenshots exposed: unformatted evidence counts, a flat scheduled-slot line in the staffing reason, and a goal label long enough to overflow the expanded campus view. This is a structured walkthrough by the implementer. No first-time user has tested the build, so no independent usability claim is made.

## Guided decision journey

All 45 backend tests and all 31 Chromium browser regressions passed. Ruff, TypeScript and the production build passed. Pytest reported the existing Starlette TestClient deprecation warning.

Started from the clean `bbe6c07` checkpoint. Recorded the existing briefing-to-decision path before editing. The redesigned walkthrough used a separate local SQLite database for demo approvals. It exercised registration, connection, automatic discovery, contributing factors, a 20-day goal over eight weeks with ₹2,00,000, matched campus results, increased demand, longer waits and the Future Lens. Reducing the budget to ₹1,85,000 produced no qualifying plan. The authorized ₹1,92,250 recovery run qualified, and the approved local record was visible after reload.

Reviewed before and after screenshots. Checked the briefing at 1920×1080, 1440×900, 1366×768 and 390×844. The full desktop and phone walkthroughs reached the persisted decision, with phone width checked at each capture. Moved scenario facts beneath the lead finding after reviewing the phone screenshot and corrected the contrast of inactive Future Lens controls. Recordings and screenshots are in the ignored `.afterif/journey-before`, `.afterif/journey-after` and `.afterif/journey-mobile` folders. This was a structured browser walkthrough. Independent first-time user research remains outstanding.

## Actionable Signals

The simplified lead finding, three solution choices and paired timing summary passed the TypeScript/Vite build and all four Signals browser tests. The phone test checks the queue headline against the signal measurements and both rounded timing results against the simulation response, then opens the detailed timeline and demand comparison.

Checked the change from `e6f64c2` on `feat/actionable-signals`. Ruff, TypeScript and the Vite production build passed. All 45 backend tests passed, with the existing Starlette TestClient deprecation warning. All 31 Chromium browser tests passed. After a final copy and automatic-loading adjustment, all four Signals browser tests passed again against the rebuilt production bundle.

The source-specific investigation retained its department filters and evidence. The solution tests distinguish a delay before booking from slow request processing, separate human follow-up from simulated actions, and verify that the selected staffing-and-rebooking plan carries the edited target into the timing comparison. A 390 px browser initially widened to 497 px when long plan names appeared. Allowing the plan buttons to wrap restored the exact 390 px width with the demand comparison and its detailed table open.

Reviewed the running desktop journey from registration through a recommended intervention and the phone demand comparison. Screenshots and the journey recording are stored separately from source under the ignored `.afterif/actionable` directory.

## Proactive intelligence

From checkpoint f0c935e, ran Ruff 0.15.12, the complete backend suite (45 passed with the existing Starlette TestClient deprecation warning), TypeScript no-emit checks, and the Vite production build. The complete local Playwright suite passed in Edge (30 tests) and again in Chromium 1255 (30 tests) after refining the analyst handoff and grouping tied sources. The browser tests exercise the registration, live demo audit, automatic discovery, refresh on reload, replay, source filters, simulation inputs, timing and sensitivity, plus the existing decision flows.

GitHub Actions run 48940358089 reported 393 px document width on a 390 px phone when opening the long-wait comparison. The automatic grid track inherited the comparison selector's intrinsic width. In Edge the child measured 358 px in a 326 px content box before the fix. A zero-minimum grid track kept the selector inside the content box. The original exact 390 px assertions passed before and after revealing long waits.

Reviewed the local production experience and recordings at 1440 × 900 and 390 × 844, including autofill, source mapping, completed analysis replay, Signals, investigation, prevention, timing and sensitivity. Screenshots and recordings are under ignored .afterif/proactive. Also loaded the connection receipt from Data & methodology. The browser test checks that the journey makes only local requests.

The published SQLite demo contained 2,720 new referrals over 24 weeks. The closing eight-week receipt reconciled 239 opening + 1,120 new − 812 attended − 31 withdrawals = 516 pending. Of these, 108 were older than 21 days. There were 71 advance cancellations. The conditional four-week projection ended at 658 pending using recent exits. The 20-day goal, eight-week simulation with seed 74 and Demand +20% projected mean closing queues of 432, 513.8 and 600.2 for immediate, one-week-later and two-week-later starts of four temporary staff plus slot recovery. No action projected 1,039.8. The first tested demand increase with failed checks for that plan was +30%.

## Linked frontier and budget preview

Ran the production app in Edge at 1920 × 1080, 1440 × 900, 1366 × 768 and 390 × 844. Compared the 1440 × 900 walkthrough and three frontier states with the previous chart and inspector. The phone run exercised touch selection, the plan-cost shortcut and the retest. The desktop regression exercised pointer dragging, arrow keys, exact rupee entry, invalid input and keyboard submission. Each capture used the loopback server with external requests blocked and reported zero page errors or horizontal overflow. The returning mark animated over 480 ms at 1440 × 900 and appeared without visible motion in reduced-motion mode.

The 20-day, eight-week run started at ₹2,00,000 and completed 158 simulations. The ₹1,85,000 challenge completed 142 and found no qualifying plan. Its closest tested plan projected a 19.3-day near-end median but met the goal and service checks in 25% of the higher-demand runs. Selecting the excluded ₹1,92,250 plan kept its marker on the cost rail and showed a layout without an active-run projection. Changing the preview made no job requests and left all qualification states in place.

**Test this budget** submitted one job with only the budget changed. Its 150 simulations qualified four temporary staff plus slot recovery at ₹1,92,250. The marker moved into the outcome plot and the inspected campus returned with the recorded projection. Reloading restored the inspected plan and campus condition. Restoring the original ₹2,00,000 settings reused that earlier result ID. Inspection and retesting left approval in the separate decision workflow.

The campus view defaults to Demand +20% when recorded. Under that condition, the no-action queue ended at a modeled 1,039.8 pending referrals. Four temporary staff alone ended at 464, and the recovered plan ended at 432. The campus views pair the same condition and use shared queue and appointment-capacity scales. Appointment capacity is a whole-horizon measure. The chart retains the active result’s goal metric and cost scale while previewing. An exact cap beyond the chart is identified as off scale. A plan outside the revised search retains its recorded cost on the rail without gaining a new projection.

The production build, all 27 Edge tests, all 35 backend tests, CI-pinned Ruff and the checkpoint diff check passed. The backend suite emitted its existing Starlette TestClient deprecation warning. Screenshots and the 35.56-second walkthrough are under `.afterif/linked-frontier/capture/`. The MP4 decoded in full at 25 fps.

## Decision Rescue and Intervention Frontier

Started `codex/decision-rescue` after checking the previous visual source ZIP against all 94 source files in the working tree. Ran the saved-results analysis and each authorized recovery through the live application on the seed-74 synthetic dataset. The original 20-day, eight-week run at ₹2,00,000 completed 158 simulations and qualified four temporary staff plus slot recovery. Its ₹1,92,250 modeled cost exceeded the revised ₹1,85,000 limit. That challenge completed 142 simulations and returned zero qualifiers.

| Authorized change from the ₹1,85,000 run | Executions | Observed qualification |
| --- | ---: | --- |
| Increase the cap by ₹7,250 to ₹1,92,250 | 150 | Four temporary staff plus slot recovery returned to the tested set and qualified. |
| Extend the horizon from eight to nine weeks | 134 | Zero plans qualified. The suggested plan repriced to ₹1,83,000 under the existing catalogue. |
| Change the median-wait target from 20 to 21 days | 142 | Four temporary staff qualified. |
| Use the wider catalogue of eligible staffing, intake, and slot-recovery combinations | 990 | Zero plans qualified. |

Each job sent only the selected change. Opening the rescue panel, browsing the frontier and inspecting projections submitted no new jobs. A repeated budget recovery with identical inputs reused the completed result through the existing cache. The browser inspected the excluded plan on the cost-only rail, opened its earlier projection, selected tested outcomes, and confirmed that a qualifying recovery still requires the separate draft and approval workflow. Desktop and 390-pixel phone runs passed horizontal bounds checks with loopback-only requests and zero browser errors.

Compared saved results from before and after this work for the original 20-day case and its ₹1,85,000 challenge. Both matched on prices, weekly queues, modeled outcomes, exclusions, qualification and guardrail statuses. An Edge run with motion enabled verified the transitions into the challenged and recovered results, the plan-return reveal, and the recovered plan's qualified mark on the tested frontier.

The ₹7,250 figure is the gap to the named plan's observed cost. The rescue search considers only a small set of single changes. It reprices the next one or two weeks using the existing catalogue and looks for recent queue clearance or a plan that needs more time to start. The target proposal uses scenario averages, which cannot establish that enough individual futures pass their checks. The wider search is subject to the existing run and candidate limits. Each proposal requires a completed job to establish qualification.

The frontier minimizes modeled cost and the active goal metric among plotted interventions. Exact ties remain visible in the selection list. Excluded plans have only a recorded cost and exclusion reason in the active run. Earlier validated measures and evidence appear with their separate provenance. Other outcomes such as department access and long waits remain in the inspector alongside the qualification checks. Review captures are in `.afterif/decision-rescue/capture/`.

The production build, all 26 Playwright tests on the Edge configuration, all 35 backend tests, Ruff and `git diff --check` passed. The competition walkthrough reached Decide 14.36 seconds after Assemble. The backend suite reported the existing Starlette TestClient deprecation warning.

## Final visual refinement

Captured the previous production build and the revised build in Edge. The revised campus camera moves in on the same wellbeing-centre location in every world during evolution and stress. Queue length interpolates the saved weekly counts on one scale across the featured futures. The queue guides mark their shared opening, and the booked and unused panels use a common scale for whole-horizon appointment capacity. The seeded opening was 516 pending referrals. At the end of Demand +20%, the modeled queues were 1,039.8 with no action, 432 with four temporary staff and slot recovery, and 464 with four temporary staff alone. The browser regression checks the proportional queue rail against those values.

The 20-day, eight-week, ₹2,00,000 walkthrough screened 18 tested plans and carried one qualifying campus into Parallel Futures. The recorded playback registered the transitions into the shortlist, into the campus, and into the updated Decision Challenge result. The retest kept the original campus visible while the live job reported progress. The delivered progress still shows 18 of 142 planned runs completed. The original job completed 158 runs. Both jobs used the same opening queue and reproduced the pre-refinement input hashes.

At ₹1,85,000 the ₹1,92,250 original plan was excluded. Four temporary staff alone cost a modeled ₹1,78,000. Its near-end median was 19.3 days versus 18.5 days for the original plan, and pending referrals averaged 406.8 versus 390.8. Approval was withheld because the closest tested plan reached the goal and service checks in 25% of the higher-demand samples. The comparison and brief identified it as **Closest tested plan — not recommended**. The recorded journey saved a review-only draft and confirmed that approval was disabled. A separate 40-day run confirmed that multiple qualifying plans still appear.

Reviewed the 42.52-second, 1440 × 900 recording and the captured screens at 1920 × 1080, 1366 × 768 and 390 × 844. The MP4 decoded in full at 25 fps. The five browser walkthroughs each made two simulation job submissions with loopback-only requests and zero browser errors. The three additional viewport walkthroughs used reduced motion and passed horizontal overflow checks. The recording and 12 screenshots are in `AFTERIF-Final-Visual-Review`, alongside the clean `AFTERIF-Final-Visual-Source.zip`.

The final production build, TypeScript, all 24 Edge tests, all 33 backend tests, Ruff and `git diff --check` passed. The backend suite emitted the existing Starlette TestClient deprecation warning.

## Decision challenge and feature freeze

Ran the production app in fresh Edge sessions with the seed-74 synthetic history. Started with the first-appointment investigation, set an eight-week goal, played the campus comparison and opened the longer-wait analysis and brief. **Challenge this decision** retained the original plan and ran the edited assumption through the existing simulation job endpoint. The browser recorded distinct job inputs and result IDs for each budget retest.

| Challenge | Observed result |
| --- | --- |
| Reduce ₹2,00,000 to ₹1,85,000 with a 20-day goal | Four temporary staff plus slot recovery exceeded the revised cap. Zero plans qualified. The brief labeled four temporary staff alone as the closest tested plan, and the primary action returned to the retained setup. |
| Reduce ₹2,00,000 to ₹1,85,000 with a 40-day goal | Four temporary staff alone became the top qualifying plan. Three temporary staff plus slot recovery also passed. The compared modeled wait moved from 18.5 to 19.3 days and pending referrals moved from 390.8 to 406.8. The browser drafted and approved the revised top plan locally. |
| Prohibit additional staffing with the 20-day goal | The previous plan was excluded before testing. The new test returned zero qualifying plans. The browser verified that editing the setup already withheld the stale draft action. |
| Tighten the 20-day goal to 10 days | The set of plans excluded before testing stayed the same. The new goal returned zero qualifying plans, and the old draft action was unavailable. |
| Add 40% referral demand or two unavailable staff | Separate tests verified a custom condition with only the requested change. Each retained the original named conditions, seed, historic scope and planning limits, and produced a completed result with a distinct input hash. |

The budget runs each started with 516 referrals. The first calculation completed 158 runs and each lower-cap calculation completed 142. The new cap ruled out two additional plans. Reloading the 40-day comparison restored both results and the revised budget. The browser also opened the combined evidence receipts and verified that changing the setup budget withheld the old draft action before a retest.

Future Explorer keeps the count of distinct plans visible and leaves individual run counts in **Test details**. The campus readouts call out whether the queue grew or shrank from its shared starting point and retain the higher-demand completion rate. The default CrashTest reveal reproduced 21.4- and 21.1-day medians with 54.2% and 45.9% of completed waits over 21 days. The department callout uses completed visits from sufficiently sampled, matched conditions when a longer wait is observed.

Reviewed the running experience at 1920 × 1080, 1440 × 900, 1366 × 768 and 390 × 844. The three still-only walkthroughs used reduced motion. All four passed the horizontal overflow check at each captured step and logged zero browser errors and zero external requests under loopback-only routing. The 42.64-second 1440 × 900 MP4 decoded in full at 25 fps. Its walkthrough used two simulation jobs and reached local approval. The delivered `AFTERIF-Visual-Review` folder holds the recording and 12 screenshots separately from `AFTERIF-Final-Source.zip`.

The final production build and TypeScript check passed. All 23 Edge tests and all 33 backend tests passed. Ruff and `git diff --check` passed. The backend suite reported the existing Starlette TestClient deprecation warning.

## First-time use audit

Walked through the running demo in fresh Edge sessions from the perspective of a Head of Student Wellbeing. Used the same seed-74 synthetic university history for the before and after checks. The walkthrough started with **Why are first appointments taking so long?**, then covered the finding and its evidence, an editable service goal, plan testing, longer waits, and saving and approving a draft in the demo.

| What the audit found | What changed |
| --- | --- |
| The welcome headline left the service and purpose implicit, and one supported question about missed appointment capacity was hidden. | The workspace explains that it helps investigate first-appointment waits and compare service changes. On a phone all four starter questions appear directly below the composer and before the competition recap. |
| The investigation process took precedence over the finding, and the first-wait figure used P90 shorthand. | The finding and figures lead the answer. The figure explains the wait for 9 in 10 completed first visits, and the process sits under **How this answer was checked**. |
| The goal, live test and saved playback relied on model terms. | The goal explains the selected measure, and **Test plans** identifies the next action. The lab states that all plans start from the same waiting list and labels testing separately from saved results. Exact test counts and assumptions remain available in disclosures. |
| The shortlist advanced on a timer even with two qualifying plans, and the next step after a failed search was unclear. | Multiple qualifying plans stay available until the user chooses. A completed run with no qualifier explains the missed check, identifies the closest tested plan and links back to the existing goal and limits. |
| The risk review had no direct route back to campus. Changing report tabs also reset its reference plan and wait breakdown. | **Back to campus** restores the current inspection. The longer-wait breakdown and chosen comparison stay in place when switching between it and the decision brief. The overall-comparison question in chat is labeled separately from plan-specific checks. |

The qualification cases used an eight-week horizon, a ₹2,00,000 cap, no permanent hiring, four samples per scenario, Normal conditions and Demand +20%. Each case completed 158 runs from a shared opening queue of 516 referrals.

| Goal for median first wait | Observed result |
| --- | --- |
| 10 days | Zero plans passed. The brief explained the closest plan's missed check and withheld action-plan approval. **Edit goal and limits** restored focus to the unchanged 10-day target. |
| 20 days | Four temporary staff plus slot recovery passed. The browser opened the longer-wait comparison and decision brief, then saved and approved a draft in the demo. |
| 40 days | Two plans passed. The shortlist waited for a keyboard selection. Four temporary staff alone carried into the brief and remained selected after returning to the investigation and back to planning. |

The browser also inspected an alternative at week 1 under Demand +20%, opened its longer-wait comparison and returned to the same scenario, week and plan. The longer-wait panel retained its **No action** reference and expanded breakdown after switching to the decision brief and back. These actions reused the saved results. In the seeded default comparison, the plans had 21.4- and 21.1-day medians, with 54.2% and 45.9% of modeled completed waits over 21 days, respectively.

Reviewed frames from the 39.28-second 1440 × 900 Edge walkthrough. The WebM decoded in full at 25 fps. The walkthrough reached local demo approval with one simulation job, zero external requests, and zero browser errors. A separate reduced-motion run at 390 × 844 checked the full route for horizontal overflow and confirmed all four starting questions fit below the composer. The browser regression checks that the competition recap is reachable by scrolling. The recording, stills and measured timings are in `.afterif/first-use/after/`.

The final run passed all 18 Edge tests and all 33 backend tests. TypeScript, the production build, Ruff and `git diff --check` passed. The backend suite reported the existing Starlette TestClient deprecation warning.

## Signature experience and art direction

Captured the working Ink & Cobalt build with the completed decision flow before changing the frontend. Reviewed 39 views per desktop size at 1920 × 1080, 1440 × 900 and 1366 × 768, then captured the same views on the revised build. The review covered the workspace, planning and playback, CrashTest, the brief and approval, reports and print, history, methodology, evidence, and the demo, empty, loading and error states. The revised build also had 39 captures at 390 × 844.

The decision and the live campus now share a desktop grid. On launch, the campus, AFTERIF mark and goal transfer into the lab. At the end of playback, the selected model transfers into the outcome comparison and brief. The comparison clips found and corrected the setup peeking above the launched model and the lab footer above CrashTest on the largest viewport. All eight lab stages fit the expanded desktop dialog. The campus had the same top position in all eight manual stages on the phone, where the longer readouts and inspection remain vertically scrollable.

The observed demand chart highlights the largest weekly excess of referrals over first appointments. The browser test checked the annotation against the displayed source rows. The default modeled case reproduced 158 plan–future runs, a shared opening queue of 516, and final-period medians of 37.4 days with no action and 18.5 days with slot recovery. CrashTest reproduced 54.2% and 45.9% of completed waits over 21 days. Marks distinguish queue pressure, booked slots and unused slots. The legend specifies the slot horizon, and the playback credits identify the representative student agents.

All 16 Edge tests, 33 backend tests, Ruff, TypeScript and the production build passed. Edge covered keyboard controls, reduced motion, Classic view, the saved scenarios, and local approval surviving reload. The backend suite emitted the existing Starlette TestClient deprecation warning.

The full Edge walkthroughs ran for 44.20 seconds at 1920 × 1080, 40.52 seconds at 1440 × 900 and 44.40 seconds at 1366 × 768. All three decoded in full at 25 fps. The inline 1440-pixel run reached six ready shared-layout transitions, and each expanded run reached seven. Each used a single simulation job, zero external requests and zero browser errors, and finished with a synthetic local approval. In the 1440-pixel recording, 1,540 sampled frame intervals had a 7.0 ms median and 14.0 ms p95 during playback.

Stills, the before-and-after comparison and full browser recordings are in `.afterif/signature/`.

## Interaction and decision experience

The guided investigation opens the editable decision statement in one step and keeps the source question and reporting scope. Quick preview is available from the statement. Future Explorer labels live computation separately from saved-result playback and uses the existing campus art to show evaluated plans, exclusions, returned runs and the shortlist.

| Check | Result |
| --- | --- |
| Recorded walkthroughs | Reviewed Edge recordings at 1440 × 900 and 390 × 844. The excluded campus enters the first visible row on the phone, the shortlist hands off to the shared opening campus, and the population reveal settles before the brief. Four native view transitions reached `ready` in each recording. The 27.52-second desktop clip and 26.96-second phone clip decoded in full at 25 fps. |
| Qualification cases | The seed-74 Standard run returned zero, one and two qualifiers with 10-, 20- and 40-day targets respectively. Each returned 158 plan–future runs. On the phone, the zero-qualifier case offered review without an action-plan approval path. The second qualifier in the 40-day case carried through the featured campus, CrashTest and the decision brief without another simulation job. |
| Responsive and keyboard review | The 390-pixel decision setup, Explorer, campus, CrashTest and brief fit without horizontal page scrolling. Submitting with an invalid seed in a closed disclosure opened Advanced settings and focused the field. Edge also exercised the scenario controls, mobile camera and reduced-motion replay. |
| Offline and regression | Both recordings and the 390- and 1440-pixel stills used one simulation job each, localhost-only traffic and zero browser errors. All 16 Edge tests, 33 backend tests, Ruff, TypeScript and the production build passed. The backend suite emitted the existing Starlette TestClient deprecation warning. |

CrashTest compared four temporary staff plus expedited intake with four temporary staff plus slot recovery. Saved whole-horizon medians were 21.4 and 21.1 days. The shares of modeled completed waits over 21 days were 54.2% and 45.9%, a difference of 8.3 percentage points. The 100-dot grids showed 54 and 46 late dots, with eight gap dots after rounding. The decision brief used a shared 0–40 day scale for the 21-day synthetic historical median and modeled final-period medians of 37.4 days under no action and 18.5 days with slot recovery.

The local recordings, stills and verification timings are in `.afterif/decision-flow/`.

## Ink & Cobalt visual identity

Saved the cinematic v8 working tree as `checkpoint/v8` (`44fda86`). Captured the existing homepage, active investigation and campus comparison in Edge, then reviewed the Ink & Cobalt versions side by side before applying the theme to the rest of the app. The theme source in `frontend/src/theme.ts` provides the CSS variables, chart colours, typed canvas materials and shared branching mark for the wordmark and favicon.

| Check | Result |
| --- | --- |
| Browser captures | Captured 33 views each at 1440 × 900, 1366 × 768 and 1920 × 1080, and 34 at 390 × 844. Reviewed the workflow, evidence, Explorer, inspection, CrashTest, decision brief, draft and approval, reports and print view, history, methodology, and loading, empty and error states. All desktop lab stages fit the expanded dialog. At 390 pixels the challenge facts fit the first viewport and the canvas held its position while the readouts remained reachable by scrolling. |
| Measured contrast | Sampled computed styles in the running app. Workspace secondary text measured 5.73:1, active navigation 5.98:1, the primary action 6.30:1, chart axes and evidence text 6.14:1, lab secondary text 7.30:1, copper queue pressure 6.83:1, qualification 7.55:1 and local approval 5.62:1. The composer boundary measured 3.22:1. |
| Recorded motion | Reviewed campus branching, activation, queue pressure, the qualifying-plan zoom and the handoffs to CrashTest and the decision brief. The 29.60-second desktop walkthrough and 17.84-second phone playback passed full decode at 25 fps. A separate 1366 × 768 run measured 2,217 animation frame intervals at 6.9 ms median, 7.1 ms p95 and 14.0 ms maximum. |
| Regression | All 16 Edge tests, 33 backend tests, Ruff, TypeScript and the production build passed. The backend suite emitted the existing Starlette TestClient deprecation warning. Edge verified pause and replay, reduced motion, scenario switching, interactive inspection, Classic view and persistent local approval. |

The seed-74 case reproduced 158 completed plan–future runs, a shared opening queue of 516, and modeled final-period medians of 18.5 days for the qualifying plan and 37.4 days for no action. The source audit matched all 12 building dimensions, the isometric projection and the three operational paths against v8. The local captures, side-by-side design review, and timing and contrast data are in `.afterif/ink-cobalt/`.

## Cinematic Parallel Futures

The seed-74 synthetic case completed 158 plan–future runs. All three campuses opened with 516 pending referrals. Under Demand +20%, the final modeled queues were 1,039.8 with no action, 432 with four temporary staff plus slot recovery, and 464 with four temporary staff alone. The staffing-only plan failed the Resilience check. Staffing plus slot recovery qualified in the completed run.

| Check | Result |
| --- | --- |
| Recorded playback | Reviewed the populated campus, the unobstructed camera pullback, staffing and recovery activation, the return to the shared opening under stress, and the guardrail reveal and final zoom. The forecourt shows queue overflow and booked and unused slots across the full horizon. Both the 18.2-second desktop recording at 1440 × 900 and the 18.0-second phone recording at 390 × 844 passed full decode at 25 fps. |
| Browser regression | All 16 Edge tests passed. The walkthrough reached Decide in 14.3 seconds. Coverage includes pause and replay, reduced motion, mobile camera selection changing the rendered campus, inspection and scenario switching, Classic view, and local approval. The playback checks use saved weekly queue points and verify the selection of a higher-demand scenario. |
| Layout and frame pacing | Checked the expanded lab at 1920 × 1080 and 1366 × 768 with all stages fitting the dialog. At 390 × 844 the stage changes kept the canvas in place, with the readouts reachable by scrolling. A separate 1366 × 768 Edge run sampled 2,208 animation frame intervals at 6.9 ms median, 7.1 ms p95, and 13.8 ms maximum. |
| Production build and backend | TypeScript, Vite, Ruff and all 33 backend tests passed. The backend suite emitted the existing Starlette TestClient deprecation warning. |

The browser captures used one simulation job each with localhost-only traffic and zero console errors. The WebM recordings and timing data are in `.afterif/cinematic-futures/`.

## Final UI/UX finishing pass

The prepared case showed 18 evaluated interventions, one exclusion before simulation, one qualifying intervention, two named conditions and 10 sampled futures. The 158 completed plan–future runs used the seed-74 synthetic dataset. The featured worlds shared an opening queue of 516. Four temporary staff plus slot recovery projected an 18.5-day final-period median versus 37.4 days with no action.

| Check | Result |
| --- | --- |
| Build and backend | TypeScript, the production Vite build, Ruff and all 33 backend tests passed. The backend suite emitted the existing Starlette TestClient deprecation warning. |
| Browser regression | All 16 Edge tests passed. Coverage includes the first-visit and reduced-motion entrance, receipt-linked figures, investigation context after navigation, scenario segments, keyboard scrub and week buttons, campus highlighting, alternative selection, report handoffs, classic rendering and local approval. |
| Responsive review | Checked 1920 × 1080, 1440 × 900, 1366 × 768 and 390 × 844. The expanded desktop lab fit at all three desktop sizes. At 390 × 844, the planning action and week transport were visible on entry. The animated Branch preview and Comparison options fit their containers. |
| Recorded motion | Reviewed the homepage assembly, screening-to-campus reveal, scenario change and both report handoffs. Edge reported three ready shared-layout snapshots. The 30.7-second, 1440 × 900 recording passed full decode at 25 fps. The full browser walkthrough reached Decide 14.1 seconds after Assemble. |
| Frame pacing | A separate 1366 × 768 Edge run captured 1,951 animation frame intervals. Median 6.9 ms, p95 7.1 ms and maximum 20.8 ms. |
| Fresh install and offline journey | Extracted the source into a fresh Windows directory and ran `.\scripts\start.ps1 -Setup -Port 8812`. The script installed the pinned dependencies, built the frontend and seeded a fresh database. With browser traffic restricted to localhost, the journey covered the investigation and chart, one explicit simulation job, scenario and week inspection, both reports and a local approval that survived reload. |

The source-only archive includes the setup script, lockfiles, synthetic seed generator, documentation and tests. The latest screenshots, recording and verification data are kept locally in `.afterif/final-ui/latest/`.

## Interactive campus and Future Explorer

Open **Inspect futures** from Decide to scrub through saved weeks, switch scenarios and focus an evaluated intervention. The campus, exact pending counts and chart use the same weekly snapshot. Normal and Demand +20% are separate modeled futures from the same opening queue. The inspected intervention carries into CrashTest and the executive decision brief.

| Check | Result |
| --- | --- |
| Build and backend | The TypeScript and production Vite build passed. All 33 backend tests and Ruff passed. The existing Starlette TestClient deprecation warning appeared. |
| Browser regression | All 15 Edge tests passed. The added checks compare the Explorer and weekly readings with the API, verify keyboard scrubbing, scenario and alternative changes, reset focus, both report handoffs and linked investigation evidence. Pause, replay, skip, reduced motion, the classic renderer and local approval passed in the existing tests. |
| Layout | Checked the campus preview, investigation charts, all eight stages, Explorer, inspection and report handoffs at 1920 × 1080, 1440 × 900, 1366 × 768 and 390 × 844. The expanded lab fit at all three desktop sizes. At 390 pixels the map focuses one campus, the week slider is visible on entry and the remaining chart readings and plan details are reachable by scrolling. |
| Recorded motion | Reviewed the Explorer-to-campus reveal and both report handoffs in the 1440 × 900 recording. Edge reported three ready shared-layout snapshots. The 27.9-second, 25 fps recording passed a full decode. The desktop rehearsal reached Decide in 14.0 seconds after Assemble. |
| Frame pacing | A separate 1366 × 768 Edge run captured 2,007 animation frame intervals. The median was 6.9 ms, the 95th percentile was 7.1 ms and the maximum was 7.5 ms. |
| Offline demo | The production build on port 8000 completed the journey with access restricted to localhost. Inspection, resetting and opening the reports reused the completed comparison. |

The seed-74 case evaluated 18 interventions across two named scenarios and 10 sampled futures, excluding one intervention before simulation. One of the interventions qualified. The comparison ran 158 plan–future combinations from an opening queue of 516. Four temporary staff plus slot recovery projected an 18.5-day final-period median compared with 37.4 days with no action. The separate 21-day historical median comes from synthetic completed visits. CrashTest reproduced 54.2% of completed waits over 21 days with expedited intake and 45.9% with slot recovery. Local screenshots, timing data and the recording are in .afterif/interactive-futures/.

## Immersive campus and investigation

Developed the opt-in campus experiment on a separate branch and compared the Branch stage with the previous lab on real seeded results before changing the default. The lab offers **Classic view**, also available at `/?lab=classic`. Switching views reuses the completed run. The campus is a conceptual site model, and its moving markers encode aggregate flow and queue density.

| Check | Result |
| --- | --- |
| Production build and browser regression | TypeScript and the Vite build passed. All 11 Edge checks passed, including evidence and tool inspection, eight playback stages, switching the renderer, a paused canvas, reduced motion, the decision handoff after inspecting an alternative, and persisted local approval. |
| Backend | All 33 tests and Ruff passed. The existing Starlette TestClient deprecation warning appeared. |
| Visual walkthrough | Captured the investigation, evidence, setup, all eight stages, decision brief and both CrashTest states at 1920 × 1080, 1440 × 900, 1366 × 768, 1024 × 768 and 390 × 844. The expanded scene held its position between stages. All desktop stages fit without scrolling. The narrow layout uses one campus camera, paired readouts and pinned transport controls. |
| Motion and frame pacing | The browser rehearsal reached Decide 13.7 seconds after Assemble began. At 1366 × 768 a separate stand-alone Edge run sampled 2,148 animation frames, with 6.9 ms median, 7.1 ms p95 and 14 ms maximum intervals. Edge reported the native decision snapshot ready. The 23.3-second motion recording passed a full decode, and the assembly, branch, handoff and CrashTest reveal were inspected in the frame sequence. |
| Live local demo | Port 8000 served the production build. The verification used synthetic university data and the offline analyst. |

The 20-day, eight-week case with a ₹2,00,000 cap and no permanent hiring produced 158 plan–future runs. All three displayed worlds started with 516 pending referrals. Under the selected 20% demand shock the no-action campus finished at 1,039.8 pending and the qualifying campus finished at 432. Across the tested futures, four temporary staff plus slot recovery projected an 18.5-day final-period median vs 37.4 days with no action, at a modeled ₹1,92,250.

CrashTest first showed whole-horizon medians of 21.4 and 21.1 days. The reveal showed 54.2% of completed visits over 21 days with expedited intake (739.6 / 1,364.5) and 45.9% with slot recovery (622 / 1,355.1). Pending referrals use their own denominator. Local captures and the before-and-after comparison are in `.afterif/immersive-campus/`.

## Premium workspace and motion overhaul

Verified on Windows 11 with Python 3.12.10, Node 24.20.0 and Microsoft Edge.

| Check | Result |
| --- | --- |
| Backend and build | All 33 backend tests, Ruff, TypeScript and the production Vite build passed. The backend suite emitted the existing Starlette TestClient deprecation warning. |
| Browser regression | All 10 Edge checks passed. Coverage includes keyboard composition, draft and investigation continuity, evidence focus, the paired model and guardrails, pause and resume, replay, skip, reduced motion, CrashTest, the handoff after inspecting an alternative, stale results, local approval and reset. |
| Responsive walkthrough | Captured the workspace, investigation, proof, setup, all seven lab stages, CrashTest and approval at 1920 × 1080, 1440 × 900, 1366 × 768, 1024 × 768 and 390 × 844. The expanded lab fit all seven stages at the checked desktop sizes. Mobile stacks the worlds and pins the expanded playback controls. The campus map uses the total source count and pathway labels on narrow screens. The full roster is available under Data. |
| Contrast spot checks | Muted text on the workspace canvas measured 5.79:1, lab status on the dark panel measured 10.07:1, and the light-surface focus outline measured 4.87:1 against white. |
| Motion review | Standard playback reached Decide 12.8 seconds after Initialize began. The 19.5-second recording passed a full decode. Inspected frame sequences of branching and the decision handoff. Edge produced the native shared-layout snapshots. Reduced motion uses direct navigation and manually selectable still stages. |
| Local build | Port 8000 served the production assets and reported the `alderbridge-74-v1` synthetic dataset in offline demo mode. Optional provider coverage used mocks. |

The prepared 20-day, eight-week case with a ₹2,00,000 cap and no permanent hiring retained 158 plan–future runs. Four temporary staff plus slot recovery qualified at a modeled ₹1,92,250. The modeled final-period median was 18.5 days vs 37.4 with no action. The separate 21-day historical median uses synthetic completed visits from the reporting period.

CrashTest reproduced 54.2% of completed visits over 21 days with expedited intake and 45.9% with slot recovery. The display uses each plan's own completed-visit denominator and reports pending referrals separately. The lab's particles visualize aggregate queue density and completion. Local captures are in `.afterif/ui-overhaul/`.

## Final competition refinement

Verified on Windows 11 with Python 3.12.10, Node 24.20.0 and Microsoft Edge.

| Check | Result |
| --- | --- |
| Backend and build | 33 backend tests passed, including five staffing follow-up cases and a check that the historical wait receipt matches the simulation scope. Ruff, TypeScript and the production build passed. |
| Full browser rehearsal | All 7 Edge checks passed. The 1920 × 1080 walkthrough reached Decide in 12.5 seconds of playback. The tests checked the opening population, shared branch density, weekly queue, stress outcomes, replay, skip, reduced motion, derived wait shares, approval, stale inputs and reset. |
| Screen-share layout | Captured and visually reviewed the 1920 × 1080 and 1366 × 768 journeys. All seven expanded stages fit the laptop viewport without scrolling. The narrow workspace and reduced-motion branch were checked at 390 pixels. |
| Live local build | Port 8000 served the current production assets and the `alderbridge-74-v1` dataset in offline demo mode. |
| Recorded fallback | The complete walkthrough, including proof, approval and reset, took 2:45. The silent captioned MP4 is 1920 × 1080 at 25 fps and passed a full decode. |

With seed 74, the 20-day goal qualified four temporary staff plus slot recovery in 158 runs. The plan cost a modeled ₹1,92,250 under the ₹2,00,000 cap. The guarded target was reached in four of four normal samples and three of four samples under 20% higher demand. The 21-day historical median is from synthetic completed visits in the reporting period. The final-period modeled medians were 37.4 days with no action and 18.5 with the plan.

CrashTest reproduced 54.2% of completed waits over 21 days for expedited intake and 45.9% for slot recovery, using their respective completed-visit totals. Each population grid rounds its share to the nearest whole dot. Queue particles represent aggregate density, and the outcomes depend on bounded model assumptions and the tested scenarios. Live provider coverage used mocks. The backend suite emitted the existing Starlette TestClient deprecation warning.

## Competition prototype

Verified on Windows 11 with Python 3.12.10, Node 24.20.0 and Microsoft Edge.

| Check | Result |
| --- | --- |
| Python, Ruff and frontend build | 28 backend tests passed. Ruff, TypeScript and the production Vite build passed. |
| Edge rehearsal | All 7 checks passed across 1920, 1440, 1024 and 390 pixels. The prepared walkthrough covered the investigation, proof, plan constraints, all seven playback stages, CrashTest, the decision brief, local approval and reset. Playback reached Decide in 10.4 seconds with screenshots enabled. |
| Input changes and motion | Changing the budget disabled drafting until the inputs matched the result again. Skip and reduced-motion manual playback passed. The narrow workspace and branch stage fit without horizontal page scrolling. |
| Local startup | Port 8000 served the current frontend build and health endpoint. A fresh session returned six offline findings. Reset rotated the workspace cookie, and the previous conversation returned 404 with the new cookie. |

The Standard case reproduced 158 runs and the qualified four temporary staff plus slot recovery plan at ₹1,92,250. The modeled final-period median was 18.5 days versus 37.4 with no action. CrashTest also reproduced the whole-horizon comparison with expedited intake. Its 21.4-day median and average 739.6 completed waits over 21 days compare with 21.1 days and 622.0 waits for slot recovery. The separate 10-day Deep case completed 2,395 runs in 12.8 seconds of engine time and qualified no plan.

The desktop journey, all seven lab stages and the narrow layouts were captured and visually inspected. The rehearsal uses synthetic records and the local analyst. Optional provider execution was exercised through mocked tests. The backend suite emitted the existing Starlette TestClient deprecation warning.

## Phase 2 upgrade

Windows 11 with Python 3.12.10, Node 24.20.0 and Microsoft Edge.

| Check | Result |
| --- | --- |
| Python and Ruff | 26 tests passed and lint passed. The original tests were retained. Added coverage includes native provider tool calls over a mocked HTTP transport, adaptive planning, forged claim rejection, sticky filters, objective-specific rankings, weekly queue conservation, and rolling forecast selection. |
| Frontend | TypeScript check and production Vite build passed. Five Playwright checks passed across 1440, 1024 and 390 pixels. The browser exercised multi-measure chat, proof, simulation-to-chat handoff, Standard and Deep, scenario switching, comparative tails and local approval. |
| Optional provider | The native transport and fallback are tested locally. Live verification needs an authorized Chat Completions endpoint, tool-capable model and key. |

Both cases use eight weeks, the same seed-74 synthetic history, a ₹2,00,000 cap, no permanent hiring and four samples per scenario.

| Case | Actual runs | Measured engine time | Outcome |
| --- | ---: | ---: | --- |
| 25-day median · Standard · Normal and +20% demand | 158 | 866 ms | Four temporary staff plus slot recovery qualified. Final-period median 18.5 days versus 37.4 with no action. Modeled cost ₹1,92,250. |
| 10-day median · Deep · Five named scenarios | 2,395 | 11,795 ms | 118 interventions tested, 11 excluded and 14 feasible options outside the execution budget. No option qualified. Closest mean final-period median 22.6 days. |

These engine timings are from a local invocation. Both counts include independent validation. The larger run used 20 screening futures and five independent futures with up to 1,917 synthetic referral journeys per future. The measured work informed a cap of 2,400 total planned runs. Outcomes remain modeled until follow-up records exist.

## Foundation baseline

Windows 11, Python 3.12.10, Node 24.20.0 and Microsoft Edge. The source was copied into an empty temporary directory, installed from both lockfiles, built and exercised with a fresh test database.

| Check | Result |
| --- | --- |
| Python pytest suite | 14 passed. Covers dataset repeatability, reconciliation, natural-language paraphrase and follow-ups, evidence isolation, provider fallback, simulation arithmetic, seeded comparisons, cancellation, caching and approval. |
| Ruff 0.15.12 | Passed. |
| TypeScript and production build | Passed with npm run build. |
| Playwright | 3 passed at 1440, 1024 and 390 pixels across the suite. The full journey used keyboard entry, chart table view, evidence, target and budget, custom stress, a paired run, local approval and reload. It finished with zero captured JavaScript errors and zero external workspace requests. |
| Local PowerShell startup script | Built the app and served health, homepage and favicon on 127.0.0.1:8000. |
| npm audit and pip-audit | Both reported zero known vulnerabilities in the checked lockfiles. |

The HTTPX integration in Starlette's test client emitted a deprecation warning. Hosted GitHub CI and a live optional intent provider remain pending. The provider timeout and invalid-response fallbacks were exercised with mocks.

## Seed 74 benchmarks

All requests use eight weeks, the 6 December 2026 snapshot, a ₹2,00,000 cap and no permanent hiring. Run timings below are measured engine times from one local invocation.

| Goal and scenarios | Actual runs | Engine time | Outcome |
| --- | ---: | ---: | --- |
| 10-day median · Quick preview under normal conditions | 19 | 152 ms | No guarded goal hit. Lowest modeled final-period median was 17 days. |
| 10-day median · Four samples in each of five named scenarios | 395 | 1,900 ms | No eligible plan. Lowest mean final-period median across those samples was 22.6 days. |
| 35-day median · Four samples each under normal and +20% demand | 158 | 861 ms | Four temporary staff plus slot recovery passed the operational gates and independent seed check. Mean final-period median was 18.5 days versus 37.4 with no action. Modeled cost was ₹1,92,250. |

Each deep total includes independent validation runs. Durations depend on the host and job settings. Figures describe paired synthetic futures. Follow-up observations are pending.

## Wellbeing reports and local development proxy

Verified on the foundation build with five Edge checks and 14 backend tests. Ruff, TypeScript and the production build passed. The backend suite emitted the existing Starlette TestClient deprecation warning.

- A browser sent an offline analyst question through a Vite dev proxy to the test backend. The forwarded Host and Origin matched the browser request, and the analyst returned a successful investigation.
- The report switched to the four-week Arts Advising scope, opened its first-wait receipt and invoked printing. At 390 pixels the report fit the viewport. Print media retained the scope, charts and dataset details and hid the application navigation and report controls.

The immersive build passed all 13 Edge checks, 33 backend tests, Ruff and the production build. Its expanded lab reached Decide in 14 seconds. The live build on port 8000 was checked at 1440 and 390 pixels and at A4 print content width. The report rendered its scoped metrics and chart labels in print media.

## Reproduce

~~~powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
uvx --from ruff==0.15.12 ruff check backend
npm.cmd run build --prefix frontend
$env:AFTERIF_E2E_CHANNEL = 'msedge'
npm.cmd run test:e2e --prefix frontend
~~~

Set AFTERIF_CAPTURE_DIR to a local output folder to capture the browser screenshots for the pitch. The smoke suite uses a fresh temporary SQLite database for each run.
