# AFTERIF Phase 2 upgrade

Baseline is main at 3c04676. The generated dataset, Python suite, TypeScript build and three browser checks passed before this branch. The existing SQLite database and its saved decisions provide the compatibility baseline.

| Priority | Files | Upgrade and acceptance check |
| --- | --- | --- |
| P0 | backend/app/analysis_tools.py, analytics.py, analyst.py | Calculate grouped metrics and period comparisons. Test chart values, shared-pool scope, tied cohorts and small samples. |
| P0 | backend/app/planner.py, investigation.py, main.py, schemas.py | Run bounded validated provider tool calls and compose the answer from verified findings. Preserve a local fallback for multi-part questions and follow-ups. Test structured transport, adaptive calls, invalid arguments, unsupported claims and provider failure. |
| P1 | frontend/src/App.tsx, components/Analyst.tsx, Charts.tsx, types.ts, styles.css | Put the analyst and analytical canvas first. Show executed data steps, current context, evidence and follow-ups. Carry the selected simulation into chat. Check desktop, tablet and mobile. |
| P2 | backend/app/simulation/engine.py, compare.py, contracts.py, jobs.py, frontend/src/components/Futures.tsx | Add meaningful intervention levels and bounded comparison modes. Visualize measured simulation outcomes and actual search counts. Verify paired randomness, cancellation and reproducibility. |
| P3 | backend/app/simulation/compare.py, frontend/src/components/Futures.tsx, docs/DEMO_SCRIPT.md | Add explicit ranking objectives, improve tail and cohort comparisons, and reproduce achievable and fragile demo cases using the same dataset. |
| P4 | backend/app/analyst.py, frontend/tests, backend/tests, README.md, docs/VALIDATION.md | Evaluate a lightweight forecast by chronological accuracy. Rerun the integration suite and record actual benchmarks and external dependencies. |

The configured provider runs through server-side AFTERIF_LLM settings. The local demo and the transport tests run with a synthetic SQLite fixture. Live verification requires an authorized provider endpoint, model and key.

The branch implements all five local priorities. See [validation](VALIDATION.md) for actual results and [the demo script](DEMO_SCRIPT.md) for the reproducible achievable and infeasible cases. Deep search is bounded and reports eligible options outside the execution budget. Real university data and live provider configuration remain separate handoff items.
