# AFTERIF Explained Simply (Your Complete Guide & Judge Playbook)

> **If you remember only one sentence:**  
> **AFTERIF is a "flight simulator" for a university's student wellbeing team.** Instead of guessing whether hiring temporary counsellors, speeding up paperwork, or refilling cancelled slots will cut student wait times, the Head of Wellbeing tests combinations of plans across stressful "parallel futures" first, checks who gets helped or hurt, and only then records a human-approved decision.

---

## 1. The 30-Second Elevator Pitch (What to Say First)

If a judge asks *"What does your project do?"*, say this:

> *"We're Team 74 on Track 05. Our user is the Head of Student Wellbeing at a university facing a **40% surge in referrals**, **12 disconnected departments**, and a **21-day typical wait** for a student's first appointment.*
>
> *Normally, leaders only have static dashboards showing what already went wrong. **AFTERIF** goes one step further — '**Explore before you decide.**'*
>
> *First, the briefing surfaces the growing waiting list. You can inspect the factors or ask a plain-English follow-up, and every single number comes with a clickable **Evidence receipt** showing the exact formula and limitations. Next, you set a real goal and budget — like cutting wait times to 20 days within ₹2 lakh and no permanent hiring — and run **Parallel Futures**, a simulation that tests different operational plans side-by-side starting from the exact same waiting list, even under a +20% demand spike. It shows you hidden trade-offs, blocks risky plans from being approved, helps you rescue impossible budgets, and creates a human-signed audit log."*

---

## 2. The Problem & Why It's Built This Way

### The Competition Scenario (ServiceNow Virtual Co-Innovation Day · Team 74 · Track 05)
The challenge brief gives three headline facts for our user (**Head of Student Wellbeing** at fictitious **Alderbridge University**):
1. **+40% rise in referrals** (demand jumped from 800 to 1,120 referrals across comparable 8-week windows).
2. **12 fragmented departments** (Engineering, Science, Business, Arts, Housing, Financial Aid, Accessibility, International Support, Academic Skills, Careers, Student Services, and Wellbeing itself — using three different intake form/ledger/referral systems with different delays).
3. **21-day typical first wait** (students are waiting 3 weeks just for their *first* routine appointment).

### What AFTERIF Covers — and What It Deliberately Does NOT Cover
Judges respect teams that know the boundaries of their system:
- **In scope:** Access to the **shared pool of routine first appointments** (scheduling capacity, intake delays, cancellation backfilling, department fairness, budgets).
- **Out of scope (deliberately blocked):** Urgent/crisis care, clinical triage, diagnosis, treatment, follow-up therapy, or predicting individual student risk. If you type *"diagnose a student"* or *"give medical advice"* into the chat, AFTERIF explicitly refuses. Operational managers plan capacity; clinicians handle clinical risk.

### Why Is It Named **AFTERIF**?
Most tools stop at *"What if?"* — *"What if we hire 4 temp staff?"*  
**AFTERIF** asks: **What happens *after* that *if* plays out?** What happens in Week 6 if demand jumps 20%, or if one department quietly gets slower while the average improves, or if speeding up paperwork just moves the traffic jam from the inbox to the waiting room?

---

## 3. What Happens in the App (Screen-by-Screen Plain English)

The sidebar has 6 sections, and the main journey flows across **three big moments**: **Investigate → Simulate & Stress-Test → Decide**.

### Moment 1: Investigate (`Workspace` tab)
When you open the app, you see:
- **The Operations Analyst (Chat + Canvas):** You can ask questions like *"Why are first appointments taking so long?"* or *"Which departments wait the longest?"*
  - Even without an internet connection or LLM API key, the **Offline analyst** understands dates, department filters/exclusions, budgets (including lakhs/crores in ₹), hiring limits, and follow-up questions.
  - Every answer gives **Observed figures**, **Supporting findings**, **Charts** (with a table toggle for accessibility), and **What these records can tell us** (limitations).
- **Clickable `Proof` / `Evidence` buttons:** Every metric card, chart, and finding opens an **Evidence receipt drawer** showing:
  - Whether the number is **Synthetic records**, a **Modeled projection**, or a **Simulation**.
  - The exact reporting dates, sample size (`sample_n`), missing record count (`missing_n`), SQLite tables read, and formula used.
- **Challenge Scenario banner & Operational overview:** Separately labels the 3 official competition numbers (`+40%`, `12`, `21 days`) from the detailed synthetic metrics below (`Median first wait`, `Active backlog`, `New referrals`, `First appointments`).

*(Note: The `Investigation history` tab lets you jump back to earlier questions, `Reports` provides a printable service summary with dataset version/hash, and `Data & methodology` explains the 12 source departments and statistical definitions.)*

---

### Moment 2: Explore (`Explore` tab)
A finding offers possible solutions. Choosing one opens a screen about that solution only: its action, how it works, the records that support it and one test button. Choosing **Compare all solutions for me** opens the broader search:

1. **How should we test it:**  
      Instead of a complicated form, it reads like a sentence:  
   > *"Reduce the **typical completed first-appointment wait** to **20 days** within **8 weeks**, with **₹2,00,000** and **no additional staff**."* The screen says the budget is a demonstration figure and explains that the typical wait is the middle completed wait.  
   The selected solution keeps its own goal, mechanism and result. Only that plan and the paired baseline are tested, so the answer never comes from an unrelated intervention.  
   Under **Advanced settings**, you can also pick stress scenarios (**Normal conditions**, **Demand +20%**, **Exam-period spike**, **Two staff unavailable**, **Combined shock**, or **Custom stress**), **Standard** vs **Deep** search, **Samples per scenario** (how many randomized futures to average), **Seed**, and **Ranking objective** (Most resilient, Lowest qualifying cost, Best target outcome, Fewest added weekly slots).

2. **Test Plans → Future Explorer & the 8-Act Campus Film:**  
   When you click **Test plans**, the simulator clones the **exact same 516-referral opening waiting list** across candidate plans and runs an 8-act visual playback on an isometric **Alderbridge University campus**:
   - **1. Assemble** & **2. Populate:** Shows the 12 campus buildings funneling referrals into the central Wellbeing Centre (`516` waiting).
   - **3. Branch:** Splits the single campus into parallel copies — *No action*, the *Winning/Closest plan*, and a *Contrast plan* — all starting at the exact same queue.
   - **4. Activate:** Shows what each plan physically changes (e.g., temporary staff capacity lighting up at the wellbeing centre, or slot recovery callback routes).
   - **5. Evolve:** Steps week-by-week (`Week 01` to `08`) under Normal conditions, showing queue bars growing or shrinking and booked vs. unused slot meters.
   - **6. Stress-test:** Reopens from the shared queue under the hardest stress scenario (e.g., **Demand +20%**), showing which campus buckles (`1,039.8` pending with No Action!) and which holds steady (`432` pending).
   - **7. Screen** & **8. Decide:** Shows plans excluded before testing, which guardrails failed or passed, and the final verdict.
   *(Tip: **Future Explorer** also lets you inspect all tested vs. excluded miniature campuses; **Inspect futures** lets you scrub any week/scenario manually; **Classic view** switches to a clean card-and-sparkline view without canvas drawing.)*

3. **Two Ways to Review the Results:**
   - **Longer waits (`CrashTest`):** Why is it called *CrashTest*? Because **medians lie**! Two plans can both look like *"~21 days median wait"*, yet one leaves far more students waiting past 3 weeks. CrashTest puts a **100-dot population grid** side by side showing the exact percentage of students waiting over **21 days**, plus a **Department access check** warning if any specific department's worst-case (P90) wait got longer.
   - **Decision brief:** Compares **Historical median** (synthetic past) vs **No action** (modeled future) vs **Selected plan** (modeled future) on one shared axis, summarizes cost and constraints, and explains why checks passed or failed.

4. **Challenge, Decision Rescue & Intervention Frontier (The "What if our budget gets cut?" Flow):**
   - **Challenge this decision:** From a passing brief, you can challenge ONE assumption (for instance, cut the budget from ₹2,00,000 to **₹1,85,000**) and retest while keeping the original campus visible side-by-side.
   - **Approval withheld:** If the budget cut eliminates the winning plan and the remaining cheaper plan fails resilience checks, AFTERIF marks it **"Closest tested plan — not recommended"** and **disables approval**.
   - **Find a way forward (`Decision Rescue`):** When zero plans qualify, AFTERIF inspects the saved run and suggests concrete single changes — e.g., *"Increase budget by ₹7,250 to ₹1,92,250 (previously validated)"*, *"Adjust goal to 21 days"*, *"Extend timeline to 9 weeks"*, or *"Search wider catalogue"*. You pick one and authorize a rerun.
   - **Explore intervention frontier:** Plots every tested plan on a **Modeled Cost vs. Outcome** chart, highlights the **Pareto frontier** (best possible trade-offs), puts over-budget excluded plans on a **cost-only rail** below, and gives you a live **Preview budget slider** to test how much extra budget would unlock an excluded plan before running a new job.

---

### Moment 3: Decide & Audit (`Decisions` tab)
AFTERIF **never makes the decision automatically**. From the Decision brief:
- If a plan **qualified**, you click **Draft action plan**, enter a **Responsible role**, **Review date**, and **Rationale**, and save it to SQLite.
- Then on the **Decisions** page, a human clicks **Approve in demo**, writing a permanent local audit record containing: the exact action list, contingency trigger (*"if overdue share or department access worsens, pause and review"*), baseline vs. projected backlog, assumptions, evidence receipts, and `"Awaiting follow-up data"`.
- If a plan **did NOT qualify**, you can only save a **Review-only draft** — the **Approve in demo** button stays disabled (and the backend enforces this with an HTTP 409 check).

---

## 4. How It Actually Works Under the Hood (No-Jargon Technical Guide)

### A. The Synthetic Dataset (`seed = 74`, `alderbridge-74-v1`)
All numbers live in a local SQLite database (`.afterif/afterif.sqlite3`) generated deterministically from `seed = 74`:
- **Timeline:** 24 published weeks (**22 June 2026 – 6 December 2026**) plus a 4-week warm-up before that so the opening waiting list already has realistic ages.
- **Why referrals jumped +40%:** The generator builds 8 earlier weeks totaling **800** referrals (`~100/week`) and the most recent 8 weeks totaling **1,120** referrals (`~140/week`). `1,120` vs `800` is literally **+40%**.
- **Why the backlog grew to 516:** There are **5 counsellors**, each doing **5 routine 30-minute appointments per weekday** (`5 × 5 × 5 = 125 slots/week`). When `~140` referrals arrive per week against `125` slots (and some slots are lost to no-shows/cancellations), the queue steadily builds up.
- **Real-world friction baked into the data:**
  - Every department has a different intake processing delay, plus a **9-day scheduling lead** before a ticket can take a slot.
  - **~3.5%** of referrals deliberately have a missing `processing` timestamp (so the Data Quality tool has real gaps to find!).
  - **82%** of booked slots are attended; **~7%** are **advance cancellations** (potentially recoverable!); **~5%** are late cancellations; **~6%** are no-shows; **2.5%** withdraw.
- **Default 8-week snapshot (12 Oct – 6 Dec 2026):**
  - `1,120` new referrals · `812` attended first visits · `21-day` median wait · `25-day` P90 wait · `516` pending referrals (`108` over 21 days) · `188` unused slots out of `1,000` scheduled (`71` advance cancellations potentially recoverable) · `24` of `1,009` ready referrals missing a processing timestamp.

### B. How the Analyst & AI Work (Zero Hallucination by Design)
In `backend/app/planner.py`, `investigation.py`, and `analysis_tools.py`:
- **Two modes, one rule:** Works **100% offline** by default (`Offline analyst`) using rule-based parsing and fuzzy department matching; or **Tool-enabled** if you configure an OpenAI-compatible Chat Completions endpoint via `AFTERIF_LLM_*` in `.env`.
- **The AI never does math or invents numbers:** When an LLM is enabled, it is locked inside a strict tool-calling loop (up to 5 rounds, 10 tool calls, 24-second cap). It can only call allowlisted Python analytics tools (`measure`, `compare_periods`, `investigate_access`, `forecast_demand`, `refine_context`, `preview_interventions`, `inspect_comparison`), and must end by calling `finish_investigation` with **exact finding IDs and chart IDs returned by Python**. Freeform numeric narration is forbidden.
- **Smart Demand Forecasting:** When asked to forecast weekly referrals, Python doesn't guess — it runs a **rolling chronological backtest** over the last 4 observed weeks comparing 3 methods (`Last-period count`, `Recent 4-period mean`, `Recent 8-period linear trend`) and only promotes the linear trend if there are ≥12 weeks of data AND its MAE (mean absolute error) beats both simpler baselines by more than 5%.
- **Privacy Guardrail (`MIN_SAMPLE = 10`):** Any department or metric bucket with 1–9 records is automatically suppressed so small groups are never exposed or over-interpreted.

### C. How the "Parallel Futures" Queue Simulator Works
In `backend/app/simulation/engine.py` and `compare.py`:
- **Daily Event Queue:** Every day across the planning horizon (e.g., 8 weeks = 56 days), referrals enter, wait through their intake delay + 9-day booking lead, and enter a FIFO queue ordered by **original request date** (so requeued cancellations don't lose their place in line). Some tickets have a deterministic weekday unavailability rule.
- **Three Operational Levers (Interventions):**
  1. **Temporary routine staff (`0–4` people):** Adds **5 weekday slots/person/day** (`25 slots/week` each), starting Week 2 (or Week 2/3 in Deep search). Modeled cost: **₹6,000 activation + ₹5,500 per active week per person**.
  2. **Expedited intake (`20%`, `45%`, or `55%` cut; Standard uses `0%` or `45%`):** Shrinks administrative intake days from Week 1. One-time modeled cost: **₹9,500 / ₹18,000 / ₹26,500**.
  3. **Cancellation recovery (`25%`, `50%`, or `75%`; Standard uses `0%` or `50%`):** Starting Week 2, attempts to refill eligible advance cancellations with a ready, available student from the queue. Modeled cost: **₹6,000/₹9,000/₹15,000 activation + ₹500/₹750/₹1,200 per active week**.
- **Search Modes:**
  - **Standard search:** Tests **20 plans** (1 *No action* baseline + 19 interventions across 5 staff × 2 intake × 2 recovery options).
  - **Deep search:** Tests up to **144 combinations** across all staff start weeks, intake levels, and recovery levels, bounded at **2,400 total executions** per job (evenly spaced across feasible costs if capped).
- **Why "Paired Futures" Matters:** Every plan is tested on the **exact same random arrival trajectories, stress shocks, and deterministic per-ticket hashes** (`uniform(seed, ticket_id, attempt, stream)`). That makes plan comparisons apples-to-apples instead of random noise.
- **Independent Seed Validation (Anti-Overfitting Check):** After screening all feasible plans across the sampled futures (default 4 samples × 2 scenarios = 8 futures), the backend takes the **top 2 screened plans + baseline** and runs them again on **brand-new independently seeded futures**. A plan can only qualify if it passes both screening AND independent validation!

### D. The 5 Operational Guardrails (Approval Gates)
To earn **Eligible for local approval**, a plan must pass the first 4 gates (plus the independent seed check):
1. **Effectiveness (*Goal and service levels*):** Meets the goal (evaluated over the final 4 weeks for wait metrics, or horizon end for backlog/overdue) **AND** completes ≥65% of total in-scope workload **AND** stays within 2 percentage points of baseline completion **AND** does not finish with a larger backlog than No Action — in **≥60%** of reference runs.
2. **Feasibility (*Cost, hiring and start dates*):** Fits budget, hiring policy, staff cap, lead time, and horizon, with **zero overtime**.
3. **Equity (*Access across departments*):** Across all 12 departments (with ≥10 completed visits on both sides), NO department suffers a **>3 day** P90 wait jump, **>8 percentage point** completion drop, or **>8 percentage point** overdue-share rise.
4. **Resilience (*Demand and staffing changes*):** Tested on Normal + at least 1 stress scenario, and hits **≥60%** guarded target attainment in *every* tested scenario (even the worst stress scenario).
5. **Evidence (*Real-world evidence*):** Always stays **Not assessed** in the demo because real university follow-up data doesn't exist yet.

### E. Tech Stack at a Glance
| Layer | What We Used | Why |
| --- | --- | --- |
| **Backend API & Math** | Python 3.12 · FastAPI · Pydantic · SQLite | Strongly typed inputs/outputs, fast deterministic Python queue simulation, zero external DB setup, parameterized SQL, workspace isolation via `HttpOnly` cookie |
| **Frontend UI** | React · TypeScript · Vite · Lucide Icons | Responsive accessible interface with keyboard dialogs, chart/table views, view transitions, and custom CSS tokens |
| **Campus Visual Engine** | Custom HTML5 2D Canvas (`site.ts`) | Isometric campus renderer driven directly by simulation queue trajectories and slot capacity metrics (with a pure SVG/DOM Classic view fallback) |
| **Verification** | Pytest (backend) · Ruff · TypeScript · Playwright (Edge/Chromium E2E) | Tests reproducibility, SQLite audit rules, guarded math, responsive layouts, and full offline browser walkthroughs |

---

## 5. Exact 3-Minute Live Demo Walkthrough (Numbers You Will See)

If you run the prepared walkthrough with **Seed 74** and the **Offline analyst**, here is the exact story and what every number means:

1. **Ask:** *"Why are first appointments taking so long?"*
   - Shows **21 days** median wait (`25 days` P90), **1,120** new referrals vs **812** first visits, **516** pending (`108` over 21 days), and **188 unused slots** out of 1,000 (`71` advance cancellations). Click **Proof** to show the Evidence receipt.
2. **Goal Setup:** Click **Set a service goal**. Keep the default: **Median first wait ≤ 20 days** in **8 weeks**, **₹2,00,000** budget, **no permanent hiring**, **Standard** search, **Normal + Demand +20%**, **4 samples**, **Seed 74**.
3. **Run `Test plans`:**
   - Tests **18 plans** (`1` excluded before simulation: 4 temp staff + intake + recovery costs ₹2,10,250 > ₹2,00,000). Total runs = **158** (`19 × 8` screening + `3 × 2` independent validation).
   - **1 plan qualifies:** **4 temporary staff + Slot recovery** at **₹1,92,250**.
   - Under **Demand +20%**, starting from **516 pending**:
     - **No action** explodes to **1,039.8** pending referrals (**37.4 days** final-period median wait across scenarios).
     - **4 temporary staff alone** ends at **464** pending — and **fails Resilience** (only hits the guarded goal in **25%** of Demand +20% runs).
     - **4 temporary staff + Slot recovery** ends at **432** pending, cuts final-period median wait to **18.5 days**, and hits the guarded target in **4/4 Normal** runs and **3/4 Demand +20%** runs!
4. **Open `Check longer waits` (`CrashTest`) → `Compare waits over 21 days`:**
   - Compares **4 temp staff + Expedited intake** vs **4 temp staff + Slot recovery**.
   - Whole-horizon medians look nearly identical (**21.4 days vs 21.1 days**), *but* CrashTest reveals **54.2% vs 45.9%** of completed waits went past 21 days (8 dots out of 100!). Why? Because rushing paperwork without recovering unused slots just fills the waiting queue faster.
5. **Open `Decision brief` → `Challenge this decision`:**
   - Drop the budget from **₹2,00,000 → ₹1,85,000** and click **Retest plans** (**142 runs**).
   - Now **0 plans qualify**! **4 temp staff alone** (`₹1,78,000`) is the closest tested plan (`19.3 days` near-end median), **but approval is withheld** because it fails the +20% demand Resilience check (`25%`).
6. **Rescue & Frontier:**
   - Click **Find a way forward** (`Decision Rescue`). It identifies the exact **₹7,250** gap to reach **₹1,92,250** (and shows the plan was previously validated), or lets you relax the target to 21 days, extend to 9 weeks, or try Deep search.
   - Click **Explore intervention frontier** to show the cost-vs-wait Pareto curve, drag/preview the budget line, and click **Run with these changes** (`150` runs) to bring the winning plan back to **Eligible for local approval**.
7. **Draft & Approve:** Save the draft with a role and review date, then click **Approve in demo** on the **Decisions** page to record the SQLite audit entry.

---

## 6. Judge Q&A Cheat Sheet (Tough Questions & Clear Answers)

### Q1: *"Is this real student data?"*
**Answer:** *"No — all university data, departments, referrals, costs, and timelines are synthetic, generated deterministically from seed 74 (`alderbridge-74-v1`). The only real competition facts are the three scenario anchors from the brief (+40% referrals, 12 departments, 21-day wait), which we visibly separate in the UI. Every chart and simulation also explicitly marks its data type and sets the real-world Evidence check to 'Not assessed'."*

### Q2: *"What if the LLM hallucinates a statistic or recommends something unsafe?"*
**Answer:** *"It can't invent numbers. First, the default demo works completely offline with deterministic Python analysis. Second, even when an LLM provider is connected, it operates under strict function-calling: Python runs every SQLite query and simulation, generates Evidence receipts, and forces the LLM to finish by selecting verified finding IDs and chart IDs — no freeform numeric narration is allowed. And clinical/individual queries are blocked outright."*

### Q3: *"Why do you have both an animated Campus AND a 'Classic view' AND an Intervention Frontier?"*
**Answer:** *"The isometric campus makes intake fragmentation and queue overflow intuitive for non-technical wellbeing leaders in a 15-second story — showing 12 departments feeding one bottleneck and branching fairly from the exact same 516-referral queue. For analytical review, Decision Frontier gives the exact Pareto cost-vs-wait trade-off, Technical Results shows weekly queue tables, and Classic view provides a canvas-free fallback."*

### Q4: *"Why does speeding up intake (Expedited Intake) perform worse than Slot Recovery?"*
**Answer:** *"Because in a bottlenecked service with 140 weekly referrals and only 125 weekly clinical slots, speeding up paperwork just gets students into the appointment queue sooner — it doesn't create new clinical capacity. By contrast, recovering advance cancellations refills existing wasted clinical time, reducing completed waits over 21 days from 54.2% to 45.9%."*

### Q5: *"What stops someone from over-optimizing a plan to one lucky simulation?"*
**Answer:** *"Three safeguards: (1) All plans are evaluated on **paired futures** with identical arrivals and noise; (2) **Resilience** requires passing ≥60% of runs in every stress scenario, not just the average; and (3) After screening, the top two candidates are re-run on a brand-new **independent seed** before they can qualify for approval."*

### Q6: *"How does this protect student privacy?"*
**Answer:** *"The UI only exposes aggregate counts and distributions — never individual student records. On top of that, **cohort suppression (`MIN_SAMPLE = 10`)** hides any metric cell or department group with fewer than 10 records. We also explicitly document in our Data Dictionary that real deployment would require formal disclosure control against overlapping-query differencing and proper university authentication."*

### Q7: *"What would it take to deploy AFTERIF at a real university?"*
**Answer:** *"Right now it's a single-worker local prototype with synthetic data and cookie-scoped browser workspaces. Real deployment would require: (1) authenticated role-based access control, (2) connecting authorized read-only exports from the university's actual EHR/ticketing systems, (3) calibrating real clinician schedules, cancellation timing, and no-show rates, and (4) governance sign-off separating operational capacity planning from clinical triage."*

---

## 7. Quick Glossary (If Someone Uses a Fancy Term)

| Term in App | What It Actually Means in Plain English |
| --- | --- |
| **P90 wait** | The wait time that **9 out of 10** completed students wait *at or below* (shows how bad the tail is, not just the middle). |
| **Paired futures** | Testing Plan A, Plan B, and "No action" on the **exact same** simulated random surges and staff absences so it's a fair test. |
| **Guarded target attainment** | Not just hitting the wait-time target, but doing it *without* letting completion drop or backlog grow worse than doing nothing. |
| **Independent seed check** | A fresh "final exam" simulation with new random seeds run on the top 2 screened plans so we don't trust a lucky screening draw. |
| **Cohort suppression** | Hiding numbers when a group has fewer than 10 records (`1–9`), for privacy and statistical reliability. |
| **Evidence receipt** | A clickable audit card attached to every number showing exact dates, sample sizes, SQL tables, formulas, and limitations. |
| **CrashTest ("Longer waits")** | A 100-dot comparison looking past average/median wait times to expose how many students wait over 3 weeks (21 days) and whether any department loses out. |
| **Intervention Frontier** | A Cost vs. Outcome plot showing the best achievable plans (the Pareto edge) plus over-budget excluded plans on a previewable cost rail. |
| **Decision Rescue** | An automatic helper when 0 plans qualify that finds the smallest single change (budget, timeline, goal, or search depth) that could bring a plan back into range. |
| **Review-only draft** | A saved record for documentation when no plan passed all checks — it deliberately blocks the **Approve** button. |
