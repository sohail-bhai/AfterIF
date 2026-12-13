# API contract

The FastAPI models in backend/app/schemas.py and backend/app/simulation/contracts.py generate /openapi.json. frontend/src/types.ts mirrors the response types the browser consumes. API dates are ISO calendar dates. Reporting bounds are inclusive. Monetary inputs are whole INR.

The connection, briefing and timing response models live in connection.py, signals.py and simulation/window.py. The briefing includes dataset version and hash, as_of, period, previous, weekly history, ranked signals, grouped components in related, evidence, optional outlook and a coverage note. Each finding includes comparison measures, scope, a rule, next action, question, evidence IDs and an editable planning context. The current scan rechecks demo coverage. Historical evaluation reads only events through the cutoff. Insufficient coverage returns a note with empty findings. Repeating the request refreshes the analysis.

To investigate, send the finding's signal_id and exact question as message on a new conversation. The server resolves the current finding and initial context. A mismatched question or missing signal returns 409. Combining a signal with an existing conversation, simulation or scope patch returns 422. For direct prevention the browser preloads the context into the existing editor. Testing requires explicit submission.

Intervention Window rows include label, full-horizon outcome, weekly pending (including opening), guarded attainment fraction, qualification, failed or incomplete checks, committed cost and fully active weeks. Qualification is null for the reference and normal-only rows. Receipt retrieval uses the workspace cookie. See the [operational policy](PROACTIVE_INTELLIGENCE.md).

## One selected solution or the whole catalogue

GET /api/simulations/catalogue returns the standard catalogue for a horizon. The browser uses it to name the exact plan, intensity and modeled cost before a run, so a displayed estimate cannot drift from the plan that is tested. Under deep search the catalogue adds intensity and start-time variants. A focus selects the earliest supported start among the variants with the matching intensity, and the result keeps that plan ID. Recovery levels are 25%, 50% and 75%; intake reductions are 20%, 45% and 55%.

A preview or job request may include an optional `focus` object with `temporary_staff`, `expedite_intake` and `recover_slots`, plus optional `recovery_pct`, `intake_reduction_pct` and `plan_id`. The percentages name the exact intensity the screen offered; when they are set, a deep search cannot select another level with the same flags. `plan_id` selects one exact catalogue plan and returns 422 if that plan is not in the current catalogue. The server then evaluates the paired baseline and only the catalogue plan with that exact intervention. `SimulationResult.focus_plan_id` names the plan that was chosen, so the browser never has to infer which plan belongs to a selected solution. If the focus plan fails the static cost, staffing or lead-time checks, it appears in `rejected` with reasons and `candidates` stays empty. A focus object that matches no catalogue plan returns 422. Without `focus`, the request keeps the existing broad candidate search and `focus_plan_id` is null.

| Method and path | Purpose |
| --- | --- |
| GET /api/health | Version, provider mode, simulation availability |
| GET /api/metadata | Dataset, source departments, cohort floor and catalogue |
| GET /api/demo/validation | Check published SQLite data and source mappings. Returns version, tables, reporting weeks, mapped source counts, referral, appointment and slot totals, processing omissions, incomplete paths and a receipt. A broken manifest returns 409. |
| GET /api/signals | Recompute the university-wide briefing. Optional as_of is an inclusive ISO date in published history. Returns 422 outside it. |
| GET /api/overview?weeks=8 | Default period KPIs, charts and receipts. Optional from, to and up to 12 repeated department_id values |
| POST /api/chat | Message with optional signal_id or conversation ID, context patch, selected simulation result ID, trace ID, and offline flag. Returns findings, charts, receipt-linked summary and actions, follow-ups and simulation references |
| GET /api/chat/progress/{id} | Data checks that actually completed for the active workspace and the supplied trace ID |
| POST /api/workspace/reset | Accepts an empty JSON object and issues a fresh local workspace cookie. Existing SQLite records are retained. |
| GET /api/conversations/{id} | Recent exchanges and context in this workspace |
| GET /api/evidence/{id} | Receipt identified by a metric, chart, finding, or comparison |
| GET /api/simulations/catalogue?weeks=… | The standard catalogue the model can test. Returns each plan ID, staffing count, intervention flags, intensity, modeled cost and lead time. Weeks must be 1–12 |
| GET /api/simulations/results/{id}/window?plan_id=… | Re-evaluate a selected candidate from a completed parallel run. Returns timing and demand rows, sample count and simulation evidence. Missing comparison returns 404. Unsupported plan or version returns 422. |
| POST /api/simulations/preview | Target, constraints, scenario, reporting scope, dataset version, seed and optional focus. One paired future |
| POST /api/simulations/jobs | Preview fields plus scenario_set, search_depth, samples_per_plan and max_candidates. Returns HTTP 202 and actual planned work counts. With focus, only that intervention and the baseline are tested |
| GET /api/simulations/jobs/{id} | Progress, elapsed time, cache hit and eventual result ID |
| POST /api/simulations/jobs/{id}/cancel | Cooperative cancellation. Send an empty JSON object |
| GET /api/simulations/results/{id} | Baseline, matching case outcomes and weekly queues, ranked options, exclusions, proofs and run counts |
| GET /api/simulations/results/{id}/rescue | Evidence-backed changes for a completed parallel run with zero qualifiers. Optionally accepts reference_id for an earlier result in the same workspace |
| GET, POST /api/decisions | List local decisions or save a draft from a tested plan. The request accepts optional `constraints`; a revised budget or staffing rule that excludes the plan returns 422. An unfinished comparison, or a result from an earlier dataset, returns 409. Approval also refuses a decision whose dataset is no longer current. A null `budget_inr` means no cap; the model does not apply an illustrative limit |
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
  "seed": 74,
  "focus": {"temporary_staff": 0, "expedite_intake": false, "recover_slots": true, "recovery_pct": 50}
}
~~~

The second payload is for POST /api/simulations/jobs. Omit `focus` to search the whole catalogue. Use /api/overview for the active dataset and scope, then poll the returned job ID. A cache match reuses a complete result for that workspace. Job status values are queued, running, complete, partial, cancelled, and failed. Preview and parallel results each include a model and dataset version.

Requests can set objective to robust, minimum_cost, best_outcome or least_added_capacity. The optional constraints.max_temporary_staff is a hard cap. Standard supports 2–12 samples per scenario. Deep supports 2–16 and the expanded catalogue. Both paths use a shared maximum of 2,400 planned executions, including baseline and validation. The result separately reports candidates tested, exclusions, untested feasible candidates, screening and validation futures, and actual executions.

The rescue response includes effective_budget_inr (`null` when no budget cap was set) and a list of options. Each option provides kind (budget, timeline, goal, or staffing), a proposed numeric value where applicable, an optional plan ID and repriced cost, earlier validation provenance, evidence IDs, and a trade-off. The staffing option expands the existing plan search. The rescue endpoint reads the saved results and prices options with the engine's catalogue rules. Choosing a proposal and authorizing it submits a job through the existing endpoint and applies every qualification check. When `custom` stress is included in `scenario_set`, each `ScenarioResult` for `custom` records its `demand_increase_pct` and `staff_unavailable` parameters.
