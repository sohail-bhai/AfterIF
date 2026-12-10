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
| backend/app/analytics.py, analyst.py and analysis_tools.py | Period and cohort metrics, chronological forecast checks, receipts, composable measures and charts |
| backend/app/planner.py and investigation.py | Typed scope, goal and constraint updates, native provider transport, bounded tool orchestration and offline planning |
| backend/app/simulation/ | Contracts, schedule model, catalogue, search, worker and decision audit routes |
| frontend/src/components/ | Analyst, chart/table views, proof, planning, CrashTest and approvals |
| frontend/src/types.ts and api.ts | Frontend response types and same-origin JSON client |

The overview and chat call the same metrics. The optional provider decides which validated functions to call, reads aggregate observations and can select more functions. It composes the response by selecting actual facts, charts and next steps. Python validates the selected IDs and owns the calculations and displayed claims. Up to five provider turns, ten analytical call attempts and a shared 24-second budget constrain the loop. The standalone simulation job API starts Standard and Deep work explicitly.

The main process uses a single local worker and one background simulation slot. Short SQLite transactions keep analysis and progress polling available during a run. Workspace cookies scope persisted conversations, receipts, simulations and approvals. Use one Uvicorn worker on loopback for this prototype. The cookie represents a local browser workspace. Public deployment requires authentication, authorization and independent resource limits.
