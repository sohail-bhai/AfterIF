# Validation · 10 December 2026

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
