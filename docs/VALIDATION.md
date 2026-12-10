# Validation · 10 December 2026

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
