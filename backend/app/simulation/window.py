"""Re-evaluate one decision with a common calendar and paired screening and validation draws."""
import random

from ..analytics import Analytics
from ..data.repository import Repository
from ..schemas import Contract, Evidence, Scenario
from .compare import summarize
from .contracts import MODEL_VERSION, Outcome, SimulationResult
from .engine import future, load_snapshot, simulate


class ComparisonRow(Contract):
    label: str
    outcome: Outcome
    pending: list[float]
    attainment: float
    qualified: bool | None
    failed: list[str]
    cost: int
    active_weeks: int


class Window(Contract):
    timing: list[ComparisonRow]
    demand: list[ComparisonRow]
    samples: int
    evidence: Evidence


def intervention_window(repo: Repository, result: SimulationResult, plan_id: str) -> Window:
    context = result.planning_context
    selected = next((r for r in result.candidates if r.plan.id == plan_id), None)
    meta = result.run_meta
    if (not selected or not context or meta.mode != "parallel" or meta.status != "complete"
            or meta.model_version != MODEL_VERSION or meta.dataset_version != repo.dataset.version):
        raise ValueError("Select a plan from a completed comparison on the current dataset.")
    plan = selected.plan
    samples = selected.scenarios[0].samples
    weeks = result.target.horizon_weeks
    rng = random.Random(meta.seed)
    seeds = [rng.getrandbits(64) for _ in range(samples + 1)]
    names = {item.id: item.name for item in repo.departments}
    snapshot = load_snapshot(repo, context.scope)
    levels = (0, 10, 20, 30, 40)
    normal = Scenario()
    cases = {}
    reference = {}
    runs = {}
    for level in levels:
        scenario = normal if not level else Scenario(name="custom", demand_increase_pct=level)
        if level == 20:
            scenario = Scenario(name="high_demand")
        cases[level] = [future(snapshot, scenario, seed, weeks, noisy=True) for seed in seeds]
        reference[level] = [simulate(snapshot, case, result.baseline.plan) for case in cases[level]]
        runs[level] = [simulate(snapshot, case, plan) for case in cases[level]]

    def row(label, level, tested, delay=0, baseline=False):
        # Report the chosen pressure level. Check qualification jointly with normal.
        group = (0, level) if level else (0,)
        def assess(indices):
            pairs = [(pressure, i) for pressure in group for i in indices]
            return summarize(result.baseline.plan if baseline else plan,
                             [tested[p][i] for p, i in pairs], [reference[p][i] for p, i in pairs],
                             [cases[p][i] for p, i in pairs], result.target, names)
        screen = assess(range(samples))
        validation = assess([samples])
        measured = screen.scenarios[-1]
        failed = [prefix + gate.name for prefix, summary in (("", screen), ("Recheck · ", validation))
                  for gate in summary.guardrails if gate.name != "Evidence" and gate.status != "pass"
                  and (level or gate.name != "Resilience")]
        deadline = context.constraints.max_lead_weeks
        if deadline is not None and not baseline and delay + plan.lead_weeks > deadline:
            failed.append("Lead time")
        return ComparisonRow(label=label, outcome=measured.outcome, pending=[p.pending for p in measured.queue],
                             attainment=measured.target_fraction, qualified=None if baseline or not level else not failed,
                             failed=failed, cost=0 if baseline else plan.modeled_cost_inr,
                             active_weeks=0 if baseline else weeks - delay - plan.lead_weeks)

    timing = [row("Start as planned", 20, runs)]
    for delay in (1, 2):
        if delay + plan.lead_weeks >= weeks:
            continue
        delayed = {p: [simulate(snapshot, case, plan, delay_weeks=delay) for case in cases[p]] for p in (0, 20)}
        timing.append(row(f"Wait {delay} week" + ("s" if delay > 1 else ""), 20, delayed, delay))
    timing.append(row("No action", 20, reference, baseline=True))
    demand = [row(f"+{p}%" if p else "Normal", p, runs) for p in levels]
    evidence = Analytics(repo, context.scope).proof(
        "intervention_window", "Timing and demand tests",
        dict(comparison=result.id, plan=plan.model_dump(), seed=meta.seed, target=result.target.model_dump(),
             timing=[item.model_dump() for item in timing], demand=[item.model_dump() for item in demand]),
        "sampled futures per condition", ["referrals", "referral_events", "slots", "appointments"], samples,
        "Matched simulation on a common calendar. Timing rows report demand +20%.",
        "Rebuild paired draws using the comparison seed. Apply delay before component lead times. "
        "Report full-horizon means and guarded target shares. Qualification requires normal and the named stress "
        "to pass screening and an independent paired recheck. Normal alone has no resilience test.",
        kind="simulation", limitations=("Full commitment cost held fixed. Later starts reduce active time.",
                                        "Demand levels share seeds but arrival counts and mix may differ."))
    return Window(timing=timing, demand=demand, samples=samples, evidence=evidence)
