# Validation · 11 December 2026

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
