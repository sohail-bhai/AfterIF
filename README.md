# AFTERIF

**See what’s coming. Explore before you decide.** Team 74 · Track 05 · ServiceNow Virtual Co-Innovation Day

The Head of Student Wellbeing at fictitious Alderbridge University can investigate routine first-appointment access, trace figures to their source, compare bounded operational plans, stress-test them, and record a local decision. The competition scenario describes a 40% rise in referrals, 12 fragmented departments, and a typical 21-day wait. The workspace labels these separately from its synthetic measurements and projections.

Start with the university briefing, inspect a contributing factor, set a service goal, compare futures and review the decision. The [guided demo](docs/DEMO_SCRIPT.md) follows the complete budget challenge and approval flow.

## Start on Windows

From the repository root in PowerShell, with Python 3.12 and Node 22.12+ or 24+ installed:

~~~powershell
.\scripts\start.ps1 -Setup
~~~

Open [the local workspace](http://127.0.0.1:8000). Setup installs the pinned dependencies, builds the frontend, and starts the local API and web server. The database is seeded on first start. Use .\scripts\start.ps1 on subsequent runs and Ctrl+C to stop. The installed demo works offline.

For the source ZIP, extract it and run the setup command from the enclosed AfterIF folder. The archive includes the seed generator and dependency lockfiles. Setup creates the environment, build and local database in the extracted copy.

For live frontend editing, run each block from the repository root in its own terminal after setup.

~~~powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
~~~

~~~powershell
npm.cmd run dev --prefix frontend
~~~

Open [the Vite development server](http://127.0.0.1:5173). Its API traffic goes through the same local origin.

## Start on macOS or Linux

~~~bash
python3.12 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci --prefix frontend
npm run build --prefix frontend
.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
~~~

## Try the workflow

On first launch, choose **Use demo university**, **Continue** and **Connect demo database**. AFTERIF checks the local SQLite history and opens **Signals**. Review the linked queue and wait findings, switch to **Demand vs visits**, then choose **Investigate this pattern** or **Explore preventive interventions**. The profile stays in this browser. **Demo controls** can replay registration. **Data & methodology** retains the connection checks. See the [review policy](docs/PROACTIVE_INTELLIGENCE.md).

1. In **Workspace**, ask “Why are first appointments taking so long?” Then ask “Compare referrals and backlog from the last four weeks with the previous four weeks.” Watch the canvas change and open **Proof** on a chart or finding. The operational snapshot is below the investigation.
2. Use **Set a service goal** to edit the goal, deadline, budget and hiring limits. From **Signals**, open a finding, choose **View solutions**, then select one solution or **Compare all solutions for me**. A selected solution opens a screen about that solution only: its mechanism, its measured evidence and one test button. You can also ask “Can we reach a median first wait of 20 days in 8 weeks with a budget of ₹2 lakh and no permanent hiring?” and use **Compare plans** from the answer.
3. Click **Test plans**. The prepared default uses **Standard**, **Normal conditions** and **Demand +20%**, with four samples per scenario and seed 74. **Future Explorer** shows which plans were tested and which passed the model checks. If several plans pass, choose one to compare. **Expand lab** opens a screen-sharing view. At **Decide**, use **Inspect futures** to check another situation or week. Campus markers represent aggregate referral flow and queue density.
4. For a selected plan, open **Compare intervention timing** below the decision brief and scrub the queue timeline. **Demand sensitivity** tests five demand levels. Use **Check longer waits** and then **Compare waits over 21 days**. The prepared comparison uses expedited intake and slot recovery at the same staffing level. **Decision brief** compares the synthetic historical median with both modeled futures.
5. From the brief, use **Challenge this decision** to change one assumption and **Retest plans**. Try a ₹1,85,000 cap on the prepared 20-day goal. When zero plans qualify, open **Find a way forward**. The earlier plan becomes budget-eligible at ₹1,92,250. Compare that change with the timeline, target, and wider plan search. Select one change and use **Run with these changes** to check qualification. Use **Compare cost and impact** to inspect tested outcomes, exclusions, and evidence. A review-only draft remains available from the brief.
6. From a qualifying brief, draft a plan and approve it in the demo. Approval writes a SQLite audit entry with the modeled baseline and evidence. **Advanced settings** offers Deep search and custom conditions. **Preview higher demand and fewer staff** tests one case with +20% demand and two staff unavailable.

The default demo uses a bounded offline planner that can run several analytical measures and carry context between questions. To enable native tool calling, copy [.env.example](.env.example) to .env and fill in the three AFTERIF_LLM settings for a Chat Completions endpoint and a model that supports strict function tools. The provider receives the submitted question, recent question context, synthetic workspace scope and bounded aggregate tool observations. Backend code validates all calls and supplies the numbers, chart rows, evidence, and approval rules. The workspace falls back to local analysis if provider execution fails.

Open **Demo controls** in the top bar to use the offline analyst or reset to a fresh browser workspace. Reset retains the dataset and existing audit records in the local database and starts a new local session. For a separate database, set AFTERIF_DB to a new path before launching.

## Verify and hand off

~~~powershell
Push-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
npm.cmd run build --prefix frontend
$env:AFTERIF_E2E_CHANNEL = 'msedge'
npm.cmd run test:e2e --prefix frontend
~~~

Playwright uses installed Microsoft Edge in this example. To use Playwright Chromium, install it from frontend using npx playwright install chromium and use the default channel. The smoke suite starts an isolated server on port 8787 and expects frontend/dist to exist.

Set AFTERIF_CAPTURE_DIR to save local verification screenshots from the browser suite. The clean source ZIP includes the tests. The final browser screenshots and 20-day walkthrough are in `AFTERIF-Final-Visual-Review`.

- [Product scope](docs/PRODUCT.md) and [demo walkthrough](docs/DEMO_SCRIPT.md)
- [Architecture](docs/ARCHITECTURE.md), [API contract](docs/API_CONTRACT.md), and [data definitions](docs/DATA_DICTIONARY.md)
- [Simulator and thresholds](docs/SIMULATION_MODEL.md), [design decisions](docs/DECISIONS.md), and [dependency sources](docs/THIRD_PARTY.md)
- [Validation](docs/VALIDATION.md) and [team handoff](docs/TASKS.md)
- [Phase 2 implementation plan](docs/PHASE_2.md)
