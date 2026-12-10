import hashlib
import math
import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta
from statistics import mean
from time import perf_counter
from uuid import uuid4

from ..analytics import Analytics, MIN_SAMPLE, quantile, validate_scope
from ..data.repository import Repository
from ..schemas import Context, Goal, Scenario
from .contracts import (
    MODEL_VERSION, SCENARIO_NAMES, CohortComparison, Guardrail, JobRequest, Outcome, Plan, PlanResult, PreviewRequest,
    Rejected, Reverse, RunMetadata, ScenarioResult, SimulationResult,
)
from .engine import Future, Run, future, load_snapshot, simulate


DEFAULT_BUDGET = 200_000
MIN_COMPLETION = 65
MIN_ATTAINMENT = .6
ACTIONS = [
    {"id": "temporary", "name": "Temporary routine staff", "levels": [0, 1, 2, 3, 4], "lead_weeks": 1,
     "cost": "₹6,000 activation + ₹5,500 per active week per person", "effect": "Five weekday slots per person per day"},
    {"id": "intake", "name": "Expedited intake", "levels": [0, 1], "lead_weeks": 0,
     "cost": "₹18,000 once", "effect": "Shorten administrative time by up to 45% using the existing slot schedule"},
    {"id": "recovery", "name": "Cancellation recovery", "levels": [0, 1], "lead_weeks": 1,
     "cost": "₹9,000 activation + ₹750 per active week", "effect": "Attempt to backfill half of advance cancellations"},
]


class Cancelled(Exception):
    pass


class TimeBudgetReached(Exception):
    pass


def constant_flow_requirement(pending: int, arrivals: float, target: int, weeks: int) -> int:
    return max(0, math.ceil(arrivals + (pending - target) / weeks))


def catalogue(weeks: int) -> list[Plan]:
    plans = []
    for staff in range(5):
        for intake in (False, True):
            for recovery in (False, True):
                labels = ([f"{staff} temporary staff"] if staff else []) + (["Expedited intake"] if intake else [])
                if recovery:
                    labels.append("Slot recovery")
                cost = staff * (6000 + 5500 * (weeks - 1)) + (18_000 if intake else 0)
                if recovery:
                    cost += 9000 + 750 * (weeks - 1)
                plans.append(Plan(
                    id=f"staff-{staff}-intake-{int(intake)}-recovery-{int(recovery)}",
                    label=" + ".join(labels) if labels else "No action",
                    temporary_staff=staff, expedite_intake=intake, recover_slots=recovery,
                    modeled_cost_inr=cost, lead_weeks=int(bool(staff or recovery)),
                ))
    return plans


@dataclass(frozen=True)
class Work:
    request: PreviewRequest | JobRequest
    baseline: Plan
    plans: list[Plan]
    rejected: list[Rejected]
    untested: int
    scenarios: list[Scenario]
    samples: int
    input_hash: str

    @property
    def validation_plans(self) -> int:
        return min(2, len(self.plans)) if isinstance(self.request, JobRequest) else 0

    @property
    def planned_runs(self) -> int:
        screening = (len(self.plans) + 1) * len(self.scenarios) * self.samples
        independent = (self.validation_plans + 1) * len(self.scenarios) if self.validation_plans else 0
        return screening + independent


def prepare(repository: Repository, request: PreviewRequest | JobRequest) -> Work:
    if request.baseline_version != repository.dataset.version:
        raise ValueError("The dataset changed. Refresh the workspace before comparing plans.")
    validate_scope(repository, request.scope)
    constraints = request.constraints
    budget = constraints.budget_inr if constraints.budget_inr is not None else DEFAULT_BUDGET
    baseline, *options = catalogue(request.target.horizon_weeks)
    plans, rejected = [], []
    for plan in options:
        reasons = []
        if plan.modeled_cost_inr > budget:
            reasons.append(f"Modeled cost exceeds the ₹{budget:,} budget.")
        if constraints.hiring_policy == "none" and plan.temporary_staff:
            reasons.append("The hiring constraint also excludes temporary staff.")
        if constraints.max_lead_weeks is not None and plan.lead_weeks > constraints.max_lead_weeks:
            reasons.append("Lead time exceeds the implementation deadline.")
        if plan.lead_weeks >= request.target.horizon_weeks:
            reasons.append("The full intervention starts after the horizon.")
        if reasons:
            rejected.append(Rejected(plan=plan, reasons=reasons))
        else:
            plans.append(plan)
    plans.sort(key=lambda item: (item.modeled_cost_inr, item.id))
    deep = isinstance(request, JobRequest)
    limit = request.max_candidates if deep else len(options)
    canonical = request.model_copy(deep=True)
    canonical.scope.department_ids = sorted(set(canonical.scope.department_ids))
    canonical.scope.excluded_department_ids = sorted(set(canonical.scope.excluded_department_ids))
    hashed = "\n".join([MODEL_VERSION, repository.dataset.content_hash, canonical.model_dump_json()])
    digest = hashlib.sha256(hashed.encode("utf-8")).hexdigest()
    return Work(request, baseline, plans[:limit], rejected, max(0, len(plans) - limit),
                request.scenario_set if deep else [request.scenario],
                request.samples_per_plan if deep else 1, digest)


def mean_outcome(runs: list[Run]) -> Outcome:
    values = {}
    for key in Outcome.model_fields:
        measured = [getattr(run.outcome, key) for run in runs if getattr(run.outcome, key) is not None]
        values[key] = round(mean(measured), 1) if measured else None
    return Outcome(**values)


def meets(run: Run, baseline: Run, target: Goal) -> bool:
    result = run.outcome
    value = {
        "median_first_wait_days": result.final_four_week_median_days,
        "p90_wait_days": result.final_four_week_p90_days,
        "backlog_end": result.pending,
        "overdue_rate": result.overdue_rate,
    }[target.metric]
    return (value is not None and value <= target.value and result.completion_rate >= MIN_COMPLETION
            and result.completion_rate + 2 >= baseline.outcome.completion_rate
            and result.pending <= baseline.outcome.pending)


def equity(runs: list[Run], baselines: list[Run], departments: dict[str, str]) -> list[CohortComparison]:
    output = []
    for department, label in departments.items():
        pairs = [(run.cohort[department], base.cohort[department]) for run, base in zip(runs, baselines)]
        measured = [(plan, base) for plan, base in pairs if min(plan.completed, base.completed) >= MIN_SAMPLE]
        if not measured:
            output.append(CohortComparison(
                department=department, label=label, status="not_assessed", largest_p90_increase_days=None,
                largest_completion_drop_pp=None, largest_overdue_increase_pp=None,
            ))
            continue
        wait = max(0, *(float(plan.p90) - float(base.p90) for plan, base in measured))
        completion = max(0, *(base.completion - plan.completion for plan, base in measured))
        overdue = max(0, *(plan.overdue - base.overdue for plan, base in measured))
        failed = wait > 3 or completion > 8 or overdue > 8
        output.append(CohortComparison(
            department=department, label=label,
            status="fail" if failed else "pass" if len(measured) == len(pairs) else "not_assessed",
            largest_p90_increase_days=round(wait, 1), largest_completion_drop_pp=round(completion, 1),
            largest_overdue_increase_pp=round(overdue, 1),
        ))
    return output


def summarize(plan: Plan, runs: list[Run], baseline: list[Run], futures: list[Future], target: Goal,
              departments: dict[str, str], *, assess: bool = True) -> PlanResult:
    hits = [meets(run, reference, target) for run, reference in zip(runs, baseline)]
    groups: dict[str, list[int]] = defaultdict(list)
    for index, case in enumerate(futures):
        groups[case.scenario.name].append(index)
    scenarios = [
        ScenarioResult(name=key, label=SCENARIO_NAMES[key], samples=len(indices),
                       outcome=mean_outcome([runs[index] for index in indices]),
                       target_fraction=round(mean(hits[index] for index in indices), 4))
        for key, indices in groups.items()
    ]
    typical = [run.outcome.final_four_week_median_days for run in runs
               if run.outcome.final_four_week_median_days is not None]
    cohorts = equity(runs, baseline, departments) if assess else []
    gates = []
    if assess:
        main = next((result for result in scenarios if result.name == "normal"), scenarios[0])
        effective = main.target_fraction >= MIN_ATTAINMENT
        tested = "normal" in groups and len(groups) > 1
        stress_performance = min(result.target_fraction for result in scenarios)
        equity_status = "fail" if any(item.status == "fail" for item in cohorts) else (
            "pass" if all(item.status == "pass" for item in cohorts) else "not_assessed"
        )
        gates = [
            Guardrail(name="Effectiveness", status="pass" if effective else "fail",
                      threshold="Goal met in ≥60% of reference runs, with ≥65% completion and no added backlog.",
                      explanation=f"{main.label} reached the guarded target in {main.target_fraction:.0%} of sampled runs."),
            Guardrail(name="Feasibility", status="pass", threshold="Cost, hiring policy and lead time within constraints.",
                      explanation="The combination passed the catalogue's static constraints. All options use zero overtime."),
            Guardrail(name="Equity", status=equity_status,
                      threshold="P90 rise ≤3 days, completion drop and overdue-share rise ≤8 points per source department.",
                      explanation="Paired full-horizon comparisons require ≥10 completed waits on both sides of every pair."),
            Guardrail(name="Resilience", status=("pass" if stress_performance >= MIN_ATTAINMENT else "fail") if tested else "not_assessed",
                      threshold="Normal plus ≥1 stress scenario, with ≥60% guarded target attainment in each.",
                      explanation=f"The lowest guarded attainment was {stress_performance:.0%}."
                      if tested else "Include normal conditions and at least one stress scenario."),
            Guardrail(name="Evidence", status="not_assessed", threshold="Validation with authorized university records.",
                      explanation="This is a synthetic operational exercise. Real-world validation is pending."),
        ]
    return PlanResult(
        plan=plan, outcome=mean_outcome(runs), scenarios=scenarios, target_fraction=round(mean(hits), 4),
        worst_overdue_rate=round(max(run.outcome.overdue_rate for run in runs), 1),
        final_median_band=[quantile(typical, .1), quantile(typical, .9)], guardrails=gates, cohorts=cohorts,
        eligible=bool(gates) and all(gate.status == "pass" for gate in gates if gate.name != "Evidence"),
    )


def compare(repository: Repository, work: Work, *, progress=lambda count: None, cancelled=lambda: False,
            timeout: float = 24) -> SimulationResult:
    start = perf_counter()
    request = work.request
    target = request.target
    deep = isinstance(request, JobRequest)
    snapshot = load_snapshot(repository, request.scope)
    names = {department.id: department.name for department in repository.departments}
    rng = random.Random(request.seed)
    explored_seeds = [rng.getrandbits(64) for _ in range(work.samples)]
    inputs = [future(snapshot, scenario, seed, target.horizon_weeks, noisy=deep)
              for scenario in work.scenarios for seed in explored_seeds]
    runs = 0

    def execute(plan: Plan, cases: list[Future]) -> list[Run]:
        nonlocal runs
        results = []
        for case in cases:
            if cancelled():
                raise Cancelled
            if perf_counter() - start > timeout:
                raise TimeBudgetReached
            results.append(simulate(snapshot, case, plan))
            runs += 1
            progress(runs)
        return results

    baseline = execute(work.baseline, inputs)
    baseresult = summarize(work.baseline, baseline, baseline, inputs, target, names, assess=False)
    candidates = []
    partial = False
    for plan in work.plans:
        try:
            candidate = summarize(plan, execute(plan, inputs), baseline, inputs, target, names)
        except TimeBudgetReached:
            partial = True
            break
        candidates.append(candidate)
    candidates.sort(key=lambda option: (
        not option.eligible, -option.target_fraction, option.worst_overdue_rate,
        option.plan.modeled_cost_inr, option.plan.id,
    ))
    validation = "The preview evaluates one paired future. Parallel Futures adds uncertainty and stress scenarios."
    outcomes = {}
    validated_futures = 0
    validated = set()
    if deep:
        validation = "Independent seed check requires a completed screening run and at least one feasible option."
        if not partial and work.validation_plans:
            sample_seed = rng.getrandbits(64)
            fresh = [future(snapshot, scenario, sample_seed, target.horizon_weeks, noisy=True) for scenario in work.scenarios]
            try:
                independent = execute(work.baseline, fresh)
                validated_futures = len(fresh)
                for result in candidates[:work.validation_plans]:
                    validation_summary = summarize(result.plan, execute(result.plan, fresh), independent, fresh, target, names)
                    outcomes[result.plan.id] = {
                        "seed": sample_seed, "guarded_target_fraction": validation_summary.target_fraction,
                        "scenario_results": [item.model_dump(mode="json") for item in validation_summary.scenarios],
                        "guardrails": [gate.model_dump(mode="json") for gate in validation_summary.guardrails],
                    }
                    if validation_summary.eligible:
                        validated.add(result.plan.id)
                validation = (
                    f"Rechecked the top {work.validation_plans} option(s) and baseline on {validated_futures} new paired "
                    f"future(s). {len(validated)} option(s) passed all operational checks on the independent seed."
                )
            except TimeBudgetReached:
                partial = True
                validation = "The time budget ended during independent validation."
        for result in candidates:
            result.eligible = result.eligible and result.plan.id in validated and not partial
        candidates.sort(key=lambda option: (
            not option.eligible, -option.target_fraction, option.worst_overdue_rate,
            option.plan.modeled_cost_inr, option.plan.id,
        ))

    assumptions = [
        "Routine first appointments share one university pool. Department filters change the goal and reporting cohort within the shared queue.",
        "Tickets keep their original request ages. The oldest eligible request can take each slot, with fixed weekday-availability assumptions.",
        "Demand and staffing use up to eight weeks of published records. New requests sample observed intake lags. Each plan uses the same arrivals, roster shocks and keyed attempt draws.",
        "Wait goals use visits completed in the final four weeks or the full horizon when shorter. Completed waits and pending ages are also reported for the full horizon.",
        "Pending overdue share uses all in-scope initial and incoming referrals as its denominator. Future withdrawals are held at zero.",
        "The exam stress adds 35% demand for up to two weeks inside the horizon. Demand and staff shocks otherwise persist through the selected horizon.",
        "Costs and lead times are invented for illustration. Temporary staff and slot recovery start in week two.",
        "Rank by passing the operational gates, then guarded target attainment, worst pending overdue share, and modeled cost.",
    ]
    if request.constraints.budget_inr is None:
        assumptions.append("Unspecified budget uses the illustrative ₹200,000 cap.")
    if request.constraints.hiring_policy is None:
        assumptions.append("The default catalogue allows temporary staffing and contains zero permanent hiring options.")
    analysis = Analytics(repository, request.scope)
    for result in [baseresult, *candidates]:
        receipt = analysis.proof(
            "scenario_comparison", result.plan.label,
            {"plan": result.plan.model_dump(mode="json"), "metrics": result.outcome.model_dump(mode="json"),
             "scenarios": [scenario.model_dump(mode="json") for scenario in result.scenarios],
             "cohorts": [cohort.model_dump(mode="json") for cohort in result.cohorts],
             "independent_check": outcomes.get(result.plan.id), "input_hash": work.input_hash, "seed": request.seed,
             "goal": target.model_dump(mode="json"), "constraints": request.constraints.model_dump(mode="json"),
             "model_version": MODEL_VERSION, "guarded_target_fraction": result.target_fraction},
            "mixed operational metrics", ["referrals", "referral_events", "slots", "appointments"],
            len(inputs), "Paired routine queue outcomes over the selected planning horizon.",
            "Replay each future under the plan. Report means across runs and per-scenario guarded attainment.",
            kind="simulation", missing=None, limitations=tuple(assumptions),
        )
        result.evidence_ids = [receipt.id]
        for guardrail in result.guardrails:
            guardrail.evidence_ids = [receipt.id]
    reverse = None
    if target.metric == "backlog_end":
        pending = sum(ticket.department in snapshot.selected for ticket in snapshot.pending)
        required = constant_flow_requirement(pending, snapshot.arrivals_per_week, int(target.value), target.horizon_weeks)
        additional = max(0, math.ceil(required - snapshot.first_visits_per_week))
        value = {"required_weekly": required, "additional_weekly": additional, "opening_pending": pending,
                 "intake_weekly": round(snapshot.arrivals_per_week, 1), "historic_weekly": round(snapshot.first_visits_per_week, 1)}
        receipt = analysis.proof(
            "reverse_backlog", "Weekly throughput required for the backlog goal", value, "visits / week",
            ["referrals", "referral_events"], pending, "Constant-flow throughput guide for the requested backlog.",
            "ceil(weekly arrivals + (opening backlog − target backlog) ÷ horizon), bounded below by zero.",
            kind="projection", limitations=("Uses historical average weekly arrivals and completions in the reporting scope.",
                                            "This arithmetic assumes steady flows and zero future withdrawals."),
        )
        reverse = Reverse(**value, evidence_ids=[receipt.id])

    return SimulationResult(
        id=f"sim-{uuid4().hex}", target=target, baseline=baseresult, candidates=candidates,
        rejected=work.rejected, qualifying_plan_id=next((result.plan.id for result in candidates if result.eligible), None),
        assumptions=assumptions, validation=validation, reverse=reverse, evidence=analysis.evidence,
        projected_start=snapshot.start, projected_end=snapshot.start + timedelta(days=target.horizon_weeks * 7 - 1),
        planning_context=Context(
            scope=request.scope, target=request.target, constraints=request.constraints,
            scenario=request.scenario, baseline_version=request.baseline_version,
        ),
        run_meta=RunMetadata(
            dataset_version=repository.dataset.version, input_hash=work.input_hash, seed=request.seed,
            futures=len(inputs) + validated_futures, actual_runs=runs, planned_runs=work.planned_runs,
            catalogue_size=1 + len(work.plans) + work.untested + len(work.rejected),
            candidates_tested=len(candidates), feasible_untested=work.untested + len(work.plans) - len(candidates),
            elapsed_ms=round((perf_counter() - start) * 1000),
            mode="parallel" if deep else "preview", status="partial" if partial else "complete",
        ),
    )


def store_result(repository: Repository, owner: str, result: SimulationResult) -> None:
    repository.save_batch("evidence", owner, ((item.id, item) for item in result.evidence))
    repository.save("simulation", result.id, owner, result)
