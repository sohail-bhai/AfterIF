# Architecture

React and TypeScript render the workspace. FastAPI handles typed, bounded requests. SQLite stores normalized synthetic source rows and private workspace records. Python implements the analytics and queue model.

~~~mermaid
flowchart LR
  UI["React workspace"] --> API["FastAPI"]
  API --> Planner["Typed intent and context"]
  Planner --> Analytics["Analytics and evidence"]
  Analytics --> DB["SQLite"]
  API --> Sim["Paired routine queue simulator"]
  Sim --> DB
  API --> Audit["Draft and approval audit"]
  Audit --> DB
~~~

| Location | Responsibility |
| --- | --- |
| backend/app/data/ | Schema, deterministic generator, read queries, bounded workspace storage |
| backend/app/analytics.py and analyst.py | Period and cohort metrics, forecast, receipts, chart specs and answer templates |
| backend/app/planner.py | Typed scope/goal/constraint updates, offline interpretation, optional intent adapter |
| backend/app/simulation/ | Contracts, schedule model, catalogue, search, worker and decision audit routes |
| frontend/src/components/ | Analyst, chart/table views, proof, planning, CrashTest and approvals |
| frontend/src/types.ts and api.ts | Frontend response types and same-origin JSON client |

The overview and chat call the same metrics. The optional provider can select an intent from a fixed enum via structured output. It receives the submitted question and previous intent. Deterministic Python produces the numbers and narrative. The standalone simulation job API is the explicit entry point for deep work.

The main process uses a single local worker and one background simulation slot. Short SQLite transactions keep analysis and progress polling available during a run. Workspace cookies scope persisted conversations, receipts, simulations and approvals. Use one Uvicorn worker on loopback for this prototype. The cookie represents a local browser workspace. Public deployment requires authentication, authorization and independent resource limits.
