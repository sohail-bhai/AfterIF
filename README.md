# AFTERIF

**Explore before you decide.** Team 74 · Track 05 · ServiceNow Virtual Co-Innovation Day

The Head of Student Wellbeing at fictitious Alderbridge University can investigate routine first-appointment access, trace figures to their source, compare bounded operational plans, stress-test them, and record a local decision. The competition scenario describes a 40% rise in referrals, 12 fragmented departments, and a typical 21-day wait. The workspace labels these separately from its synthetic measurements and projections.

## Start on Windows

From the repository root in PowerShell, with Python 3.12 and Node 22.12+ or 24+ installed:

~~~powershell
.\scripts\start.ps1 -Setup
~~~

Open [the local workspace](http://127.0.0.1:8000). Setup installs the pinned dependencies, builds the frontend, and starts the local API and web server. The database is seeded on first start. Use .\scripts\start.ps1 on subsequent runs and Ctrl+C to stop. The installed demo works offline.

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

1. In **Workspace**, ask “Why are first appointments taking so long?” Open a chart's **Proof** and switch the chart to its data table.
2. Ask “Can we reduce typical waiting time to 10 days in 8 weeks, with a budget of Rs 200,000 and no permanent hiring?” Open **Compare interventions**. The seeded comparison shows the gap to the goal.
3. Open **Parallel Futures settings**, choose scenarios, and run the comparison. **Break my decision** recomputes a preview at +20% demand and two staff unavailable.
4. For the local approval flow, set 35 days over 8 weeks at ₹2,00,000. Select **Normal conditions** and **Demand +20%** with 4 samples per scenario and seed 74. Open **CrashTest**, draft the qualifying plan, then approve it in the demo. Approvals write a SQLite audit entry with the modeled baseline and proof.

The default analyst uses a limited offline intent parser. For optional provider-assisted intent selection, copy [.env.example](.env.example) to .env and fill in the three AFTERIF_LLM settings for your provider. The integration sends the typed question and previous intent. Backend code owns all metrics, charts, prices, narratives, and approval rules.

For an independent fresh demo, set AFTERIF_DB to a new path before launching. Use **New conversation** to clear the visible analyst thread for your tab. The app preserves each database on startup.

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

- [Product scope](docs/PRODUCT.md) and [demo walkthrough](docs/DEMO_SCRIPT.md)
- [Architecture](docs/ARCHITECTURE.md), [API contract](docs/API_CONTRACT.md), and [data definitions](docs/DATA_DICTIONARY.md)
- [Simulator and thresholds](docs/SIMULATION_MODEL.md), [design decisions](docs/DECISIONS.md), and [dependency sources](docs/THIRD_PARTY.md)
- [Validation](docs/VALIDATION.md) and [team handoff](docs/TASKS.md)
