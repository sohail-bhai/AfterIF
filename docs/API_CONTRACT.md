# API contract

The FastAPI models in backend/app/schemas.py and backend/app/simulation/contracts.py generate /openapi.json. frontend/src/types.ts mirrors the response types the browser consumes. API dates are ISO calendar dates. Reporting bounds are inclusive. Monetary inputs are whole INR.

| Method and path | Purpose |
| --- | --- |
| GET /api/health | Version, provider mode, simulation availability |
| GET /api/metadata | Dataset, source departments, cohort floor and catalogue |
| GET /api/overview?weeks=8 | Default period KPIs, charts and receipts. Optional from, to, department_id |
| POST /api/chat | Message with optional conversation ID, context patch, selected simulation result ID, trace ID, and offline flag. Returns findings, charts, receipt-linked summary and actions, follow-ups and simulation references |
| GET /api/chat/progress/{id} | Data checks that actually completed for the active workspace and the supplied trace ID |
| POST /api/workspace/reset | Accepts an empty JSON object and issues a fresh local workspace cookie. Existing SQLite records are retained. |
| GET /api/conversations/{id} | Recent exchanges and context in this workspace |
| GET /api/evidence/{id} | Receipt identified by a metric, chart, finding, or comparison |
| POST /api/simulations/preview | Target, constraints, scenario, reporting scope, dataset version and seed. One paired future |
| POST /api/simulations/jobs | Preview fields plus scenario_set, search_depth, samples_per_plan and max_candidates. Returns HTTP 202 and actual planned work counts |
| GET /api/simulations/jobs/{id} | Progress, elapsed time, cache hit and eventual result ID |
| POST /api/simulations/jobs/{id}/cancel | Cooperative cancellation. Send an empty JSON object |
| GET /api/simulations/results/{id} | Baseline, matching case outcomes and weekly queues, ranked options, exclusions, proofs and run counts |
| GET /api/simulations/results/{id}/rescue | Evidence-backed changes for a completed parallel run with zero qualifiers. Optionally accepts reference_id for an earlier result in the same workspace |
| GET, POST /api/decisions | List local decisions or save a draft from a tested plan |
| GET /api/decisions/{id} | An immutable plan snapshot and its current audit state |
| POST /api/decisions/{id}/approve | Approve an eligible local draft idempotently. Send an empty JSON object |

POST bodies are bounded JSON with a Content-Length header. The client should send the same workspace cookie on all requests. Client-facing API errors carry code, message and request_id. Chat can return needs_clarification or insufficient_data with HTTP 200. POST /api/chat may compute a cheap preview when the user gives a goal. An explicit simulation job starts Parallel Futures.

Chat's provider path selects from the typed tool schemas in backend/app/investigation.py. A tool can measure, compare periods, forecast, investigate access, refine context, preview or inspect a comparison, or choose the evidence to include in the answer. The server checks all arguments and all returned identifiers. Generated chart rows and displayed findings originate in backend calculations. A selected simulation is resolved in the current workspace. Newer results carry a typed planning context so its period, departments, goal, budget and staffing restrictions can be restored for follow-ups.

Sending offline as true runs the local tools directly, even with an optional provider configured. The lab's playback runs in the browser against completed simulation responses. The job state and run counts come from the existing simulation API.

New Parallel Futures results also include a synthetic observed first-wait receipt for the comparison's historical reporting scope. Its median uses completed first appointments within that reporting period. The projected medians are averages of each future's final-period median.

## Requests

~~~json
{"message":"Why are first appointments taking so long?"}
~~~

~~~json
{
  "target": {"metric": "median_first_wait_days", "value": 35, "horizon_weeks": 8},
  "scope": {"period": {"start": "2026-10-12", "end": "2026-12-06"}},
  "constraints": {"budget_inr": 200000, "hiring_policy": "no_permanent"},
  "baseline_version": "alderbridge-74-v1",
  "scenario_set": [{"name": "normal"}, {"name": "high_demand"}],
  "samples_per_plan": 4,
  "seed": 74
}
~~~

The second payload is for POST /api/simulations/jobs. Use /api/overview for the active dataset and scope, then poll the returned job ID. A cache match reuses a complete result for that workspace. Job status values are queued, running, complete, partial, cancelled, and failed. Preview and parallel results each include a model and dataset version.

Requests can set objective to robust, minimum_cost, best_outcome or least_added_capacity. The optional constraints.max_temporary_staff is a hard cap. Standard supports 2–12 samples per scenario. Deep supports 2–16 and the expanded catalogue. Both paths use a shared maximum of 2,400 planned executions, including baseline and validation. The result separately reports candidates tested, exclusions, untested feasible candidates, screening and validation futures, and actual executions.

The rescue response includes effective_budget_inr and a list of options. Each option provides kind (budget, timeline, goal, or staffing), a proposed numeric value where applicable, an optional plan ID and repriced cost, earlier validation provenance, evidence IDs, and a trade-off. The staffing option expands the existing plan search. The rescue endpoint reads the saved results and prices options with the engine's catalogue rules. Choosing a proposal and authorizing it submits a job through the existing endpoint and applies every qualification check.
