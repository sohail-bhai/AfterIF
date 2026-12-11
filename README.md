# AFTERIF

**Explore before you decide.** Team 74 · Track 05 · ServiceNow Virtual Co-Innovation Day

The Head of Student Wellbeing at fictitious Alderbridge University can investigate routine first-appointment access, trace figures to their source, compare bounded operational plans, stress-test them, and record a local decision. The competition scenario describes a 40% rise in referrals, 12 fragmented departments, and a typical 21-day wait. The workspace labels these separately from its synthetic measurements and projections.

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

1. In **Workspace**, ask “Why are first appointments taking so long?” Then ask “Compare referrals and backlog from the last four weeks with the previous four weeks.” Watch the canvas change and open **Proof** on a chart or finding. The operational snapshot is below the investigation.
2. Ask “Can we reach a median first wait of 20 days in 8 weeks with a budget of ₹2 lakh and no permanent hiring?” or use **Try a 20-day goal**. Open **Compare interventions** and confirm the goal, timeline, budget and hiring policy.
3. Click **Explore Futures**. The prepared default uses **Standard**, **Normal conditions** and **Demand +20%**, with four samples per scenario and seed 74. Use **Expand lab** for the eight-stage playback. **Future Explorer** shows completed screening results. At **Decide**, open **Inspect futures** to compare modeled scenarios or revisit a week. Campus markers represent aggregate referral flow and queue density.
4. Open **CrashTest** and choose **Compare expedited intake** to see how two plans with similar medians differ in their long waits. Open **Decision brief** to compare the synthetic historical median with both modeled futures. Draft a qualifying plan and approve it in the demo. Approval writes a SQLite audit entry with the modeled baseline and proof.
5. For the fragile case, set 10 days and use **Advanced settings** to choose **Deep** plus all five named scenarios with the same seed and sample count. Inspect the closest tested outcome. **Break my decision** runs a quick preview with +20% demand and two staff unavailable.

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

Set AFTERIF_CAPTURE_DIR to save local verification screenshots from the browser suite. The source ZIP contains the test suite. Local captures are kept separately.

- [Product scope](docs/PRODUCT.md) and [demo walkthrough](docs/DEMO_SCRIPT.md)
- [Architecture](docs/ARCHITECTURE.md), [API contract](docs/API_CONTRACT.md), and [data definitions](docs/DATA_DICTIONARY.md)
- [Simulator and thresholds](docs/SIMULATION_MODEL.md), [design decisions](docs/DECISIONS.md), and [dependency sources](docs/THIRD_PARTY.md)
- [Validation](docs/VALIDATION.md) and [team handoff](docs/TASKS.md)
- [Phase 2 implementation plan](docs/PHASE_2.md)
