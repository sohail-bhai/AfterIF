import hashlib
import math
import random
from collections import defaultdict
from dataclasses import dataclass
from datetime import timedelta
from itertools import product
from statistics import mean
from time import perf_counter
from uuid import uuid4

from ..analytics import Analytics, MIN_SAMPLE, quantile, validate_scope
from ..data.repository import Repository
from ..schemas import Constraints, Context, Goal, Scenario
from .contracts import (
    MODEL_VERSION, OBJECTIVE_LABELS, SCENARIO_NAMES, CohortComparison, Guardrail, JobRequest, Outcome, Plan, PlanResult, PreviewRequest,
    QueuePoint, Rejected, Reverse, RunMetadata, ScenarioResult, SimulationResult,
)
from .engine import Future, Run, future, load_snapshot, simulate


DEFAULT_BUDGET = 200_000
MIN_COMPLETION = 65
MIN_ATTAINMENT = .6
MAX_PLANNED_RUNS = 2_400
INTAKE_COST = {0: 0, 20: 9500, 45: 18000, 55: 26500}
RECOVERY_COST = {0: (0, 0), 25: (6000, 500), 50: (9000, 750), 75: (15000, 1200)}
ACTIONS = [
    {"id": "temporary", "name": "Temporary routine staff", "levels": [0, 1, 2, 3, 4], "lead_weeks": 1,
     "cost": "₹6,000 activation + ₹5,500 per active week per person", "effect": "Five weekday slots per person per day"},
    {"id": "intake", "name": "Process requests faster", "levels": list(INTAKE_COST), "lead_weeks": 0,
     "cost": "₹9,500 to ₹26,500 once", "effect": "Reduce administrative duration using the existing clinical schedule"},
    {"id": "recovery", "name": "Cancellation recovery", "levels": list(RECOVERY_COST), "lead_weeks": 1,
     "cost": "Activation plus an active-week cost, varying by coverage",
     "effect": "Attempt to backfill 25%, 50% or 75% of eligible advance cancellations"},
]


class Cancelled(Exception):
    pass


class TimeBudgetReached(Exception):
    pass


def constant_flow_requirement(pending: int, arrivals: float, target: int, weeks: int) -> int:
    return max(0, math.ceil(arrivals + (pending - target) / weeks))


def catalogue(weeks: int, *, expanded: bool = False) -> list[Plan]:
    plans = []
    staffing = [(count, delay) for count in range(5) for delay in ((1, 2) if expanded and count else (1,))]
    intakes = INTAKE_COST if expanded else (0, 45)
    recoveries = RECOVERY_COST if expanded else (0, 50)
    for (staff, delay), intake, recovery in product(staffing, intakes, recoveries):
        labels = []
        if staff:
            labels.append(f"{staff} temporary staff" + (f" from week {delay + 1}" if expanded else ""))
        if intake:
            labels.append(f"Intake −{intake}%" if expanded else "Process requests faster")
        if recovery:
            labels.append(f"Recover {recovery}% of eligible slots" if expanded else "Reuse cancelled appointments")
        activation, active_week = RECOVERY_COST[recovery]
        cost = staff * (6000 + 5500 * max(0, weeks - delay)) + INTAKE_COST[intake] + activation + active_week * (weeks - 1)
        id = (f"staff-{staff}-intake-{intake}-recovery-{recovery}-lead-{delay}" if expanded else
              f"staff-{staff}-intake-{int(bool(intake))}-recovery-{int(bool(recovery))}")
        plans.append(Plan(
            id=id, label=" + ".join(labels) if labels else "No action",
            temporary_staff=staff, expedite_intake=bool(intake), recover_slots=bool(recovery),
            modeled_cost_inr=cost, lead_weeks=max(delay if staff else 0, int(bool(recovery))),
            intake_reduction_pct=intake, recovery_pct=recovery, staffing_lead_weeks=delay,
        ))
    return plans


def static_rejections(plan: Plan, constraints: Constraints, weeks: int) -> list[str]:
    budget = constraints.budget_inr
    reasons = []
    if budget is not None and plan.modeled_cost_inr > budget:
        reasons.append(f"Modeled cost exceeds the ₹{budget:,} budget.")
    if constraints.hiring_policy == "none" and plan.temporary_staff:
        reasons.append("The hiring constraint also excludes temporary staff.")
    if constraints.max_temporary_staff is not None and plan.temporary_staff > constraints.max_temporary_staff:
        reasons.append("The plan exceeds the temporary staffing cap.")
    if constraints.max_lead_weeks is not None and plan.lead_weeks > constraints.max_lead_weeks:
        reasons.append("Lead time exceeds the implementation deadline.")
    if plan.lead_weeks >= weeks:
        reasons.append("The full intervention starts after the horizon.")
    return reasons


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
    focus_id: str | None = None

    @property
    def screening_futures(self) -> int:
        return len(self.scenarios) * self.samples

    @property
    def validation_plans(self) -> int:
        return min(2, len(self.plans)) if isinstance(self.request, JobRequest) else 0

    @property
    def planned_runs(self) -> int:
        screening = (len(self.plans) + 1) * self.screening_futures
        independent = (self.validation_plans + 1) * len(self.scenarios) if self.validation_plans else 0
        return screening + independent


def focuses_on(plan: Plan, focus) -> bool:
    if focus.plan_id is not None:
        return plan.id == focus.plan_id
    return (plan.temporary_staff == focus.temporary_staff and plan.expedite_intake == focus.expedite_intake
            and plan.recover_slots == focus.recover_slots
            and (focus.intake_reduction_pct is None or plan.intake_reduction_pct == focus.intake_reduction_pct)
            and (focus.recovery_pct is None or plan.recovery_pct == focus.recovery_pct))


def prepare(repository: Repository, request: PreviewRequest | JobRequest) -> Work:
    if request.baseline_version != repository.dataset.version:
        raise ValueError("The dataset changed. Refresh the workspace before comparing plans.")
    validate_scope(repository, request.scope)
    constraints = request.constraints
    parallel = isinstance(request, JobRequest)
    expanded = parallel and request.search_depth == "deep"
    baseline, *options = catalogue(request.target.horizon_weeks, expanded=expanded)
    plans, rejected = [], []
    for plan in options:
        reasons = static_rejections(plan, constraints, request.target.horizon_weeks)
        if reasons:
            rejected.append(Rejected(plan=plan, reasons=reasons))
        else:
            plans.append(plan)
    # A selected solution narrows the comparison to that intervention only. The baseline stays for the paired comparison.
    focus_id = None
    if request.focus is not None:
        # Deep search adds intensity and start-time variants that share the same flags. The focus names
        # the offered intensity, so the test uses that exact variant and the earliest supported start.
        matched = sorted((plan for plan in options if focuses_on(plan, request.focus)),
                         key=lambda plan: (plan.lead_weeks, plan.modeled_cost_inr, plan.id))
        if not matched:
            raise ValueError("The selected solution is not available for this goal and horizon.")
        focus_id = matched[0].id
        plans = [plan for plan in plans if plan.id == focus_id]
        rejected = [item for item in rejected if item.plan.id == focus_id]
    plans.sort(key=lambda item: (item.modeled_cost_inr, item.id))
    scenarios = request.scenario_set if parallel else [request.scenario]
    samples = request.samples_per_plan if parallel else 1
    limit = len(options)
    if parallel:
        cap = (MAX_PLANNED_RUNS - 3 * len(scenarios)) // (len(scenarios) * samples) - 1
        limit = min(limit, request.max_candidates or limit, cap)
    selected = plans[:limit]
    if expanded and 1 < limit < len(plans):
        selected = [plans[round(index * (len(plans) - 1) / (limit - 1))] for index in range(limit)]
    canonical = request.model_copy(deep=True)
    canonical.scope.department_ids = sorted(set(canonical.scope.department_ids))
    canonical.scope.excluded_department_ids = sorted(set(canonical.scope.excluded_department_ids))
    hashed = "\n".join([MODEL_VERSION, repository.dataset.content_hash, canonical.model_dump_json()])
    digest = hashlib.sha256(hashed.encode("utf-8")).hexdigest()
    return Work(request, baseline, selected, rejected, len(plans) - len(selected), scenarios, samples, digest, focus_id)


def mean_outcome(runs: list[Run]) -> Outcome:
    values = {}
    for key in Outcome.model_fields:
        measured = [getattr(run.outcome, key) for run in runs if getattr(run.outcome, key) is not None]
        values[key] = round(mean(measured), 1) if measured else None
    return Outcome(**values)


def queue_summary(runs: list[Run]) -> list[QueuePoint]:
    return [
        QueuePoint(week=week, pending=round(mean(values), 1),
                   p10=quantile(values, .1) if len(values) > 1 else None,
                   p90=quantile(values, .9) if len(values) > 1 else None)
        for week, values in enumerate(zip(*(run.weekly_pending for run in runs), strict=True))
    ]


def target_value(result: Outcome, target: Goal) -> float | None:
    return {
        "median_first_wait_days": result.final_four_week_median_days,
        "p90_wait_days": result.final_four_week_p90_days,
        "backlog_end": result.pending,
        "overdue_rate": result.overdue_rate,
    }[target.metric]


def meets(run: Run, baseline: Run, target: Goal) -> bool:
    result = run.outcome
    value = target_value(result, target)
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
                largest_completion_drop_pp=None, largest_overdue_increase_pp=None, paired_runs=0,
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
            paired_runs=len(measured),
            baseline_p90_days=round(mean(float(base.p90) for _, base in measured), 1),
            plan_p90_days=round(mean(float(plan.p90) for plan, _ in measured), 1),
        ))
    return output


def summarize(plan: Plan, runs: list[Run], baseline: list[Run], futures: list[Future], target: Goal,
              departments: dict[str, str], *, assess: bool = True) -> PlanResult:
    hits = [meets(run, reference, target) for run, reference in zip(runs, baseline)]
    groups: dict[str, list[int]] = defaultdict(list)
    for index, case in enumerate(futures):
        groups[case.scenario.name].append(index)
    scenarios = [
        ScenarioResult(
            name=key, label=SCENARIO_NAMES[key], samples=len(indices),
            outcome=mean_outcome([runs[index] for index in indices]),
            queue=queue_summary([runs[index] for index in indices]),
            target_fraction=round(mean(hits[index] for index in indices), 4),
            demand_increase_pct=futures[indices[0]].scenario.demand_increase_pct if key == "custom" else None,
            staff_unavailable=futures[indices[0]].scenario.staff_unavailable if key == "custom" else None,
        )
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
        weakest = min(scenarios, key=lambda result: result.target_fraction)
        stress_performance = weakest.target_fraction
        equity_status = "fail" if any(item.status == "fail" for item in cohorts) else (
            "pass" if all(item.status == "pass" for item in cohorts) else "not_assessed"
        )
        affected = ", ".join(item.label for item in cohorts if item.status == "fail")
        gates = [
            Guardrail(name="Effectiveness", status="pass" if effective else "fail",
                      threshold="Goal met in ≥60% of reference runs, with ≥65% completion and no added backlog.",
                      explanation=f"{main.label} reached the guarded target in {main.target_fraction:.0%} of sampled runs."),
            Guardrail(name="Feasibility", status="pass", threshold="Cost, hiring policy and lead time within constraints.",
                      explanation="The combination passed the catalogue's static constraints. All options use zero overtime."),
            Guardrail(name="Equity", status=equity_status,
                      threshold="P90 rise ≤3 days, completion drop and overdue-share rise ≤8 points per source department.",
                      explanation=f"At least one access threshold failed for {affected}." if affected else
                      "Paired full-horizon comparisons require ≥10 completed waits on both sides of every pair."),
            Guardrail(name="Resilience", status=("pass" if stress_performance >= MIN_ATTAINMENT else "fail") if tested else "not_assessed",
                      threshold="Normal plus ≥1 stress scenario, with ≥60% guarded target attainment in each.",
                      explanation=f"{weakest.label} had the lowest guarded attainment at {stress_performance:.0%}."
                      if tested else "Include normal conditions and at least one stress scenario."),
            Guardrail(name="Evidence", status="not_assessed", threshold="Validation with authorized university records.",
                      explanation="This is a synthetic operational exercise. Real-world validation is pending."),
        ]
    return PlanResult(
        plan=plan, outcome=mean_outcome(runs), scenarios=scenarios, target_fraction=round(mean(hits), 4),
        worst_overdue_rate=round(max(run.outcome.overdue_rate for run in runs), 1),
        final_median_band=[quantile(typical, .1), quantile(typical, .9)], guardrails=gates, cohorts=cohorts,
        eligible=bool(gates) and all(gate.status == "pass" for gate in gates if gate.name != "Evidence"),
        added_weekly_slots=round(max(0, mean(run.outcome.available_slots - base.outcome.available_slots
                                            for run, base in zip(runs, baseline, strict=True))) / target.horizon_weeks, 1),
    )


def ranking_key(option: PlanResult, request: PreviewRequest):
    preview_qualifies = (not isinstance(request, JobRequest) and option.target_fraction >= MIN_ATTAINMENT
                         and all(gate.status == "pass" for gate in option.guardrails
                                 if gate.name in {"Effectiveness", "Feasibility", "Equity"}))
    qualifies = option.eligible or preview_qualifies
    robust = (-option.target_fraction, option.worst_overdue_rate, option.plan.modeled_cost_inr)
    first = ()
    if request.objective == "minimum_cost" and qualifies:
        first = (option.plan.modeled_cost_inr,)
    elif request.objective == "least_added_capacity" and qualifies:
        first = (option.added_weekly_slots if option.added_weekly_slots is not None else math.inf,)
    elif request.objective == "best_outcome":
        value = target_value(option.outcome, request.target)
        first = (value if value is not None else math.inf,)
    return (not qualifies, *first, *robust, option.plan.id)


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
    candidates.sort(key=lambda option: ranking_key(option, request))
    validation = "The preview evaluates one paired future. Parallel Futures adds uncertainty and stress scenarios."
    outcomes = {}
    validated_futures = 0
    max_arrivals = max(len(case.arrivals) for case in inputs)
    validated = set()
    if deep:
        validation = "Independent seed check requires a completed screening run and at least one feasible option."
        if not partial and work.validation_plans:
            sample_seed = rng.getrandbits(64)
            fresh = [future(snapshot, scenario, sample_seed, target.horizon_weeks, noisy=True) for scenario in work.scenarios]
            try:
                independent = execute(work.baseline, fresh)
                validated_futures = len(fresh)
                max_arrivals = max(max_arrivals, *(len(case.arrivals) for case in fresh))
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
        candidates.sort(key=lambda option: ranking_key(option, request))

    assumptions = [
        "Routine first appointments share one university pool. Department filters change the goal and reporting cohort within the shared queue.",
        "Tickets keep their original request ages. The oldest eligible request can take each slot, with fixed weekday-availability assumptions.",
        "Demand and staffing use up to eight weeks of published records. New requests sample observed intake lags. Each plan uses the same arrivals, roster shocks and keyed attempt draws.",
        "Wait goals use visits completed in the final four weeks or the full horizon when shorter. Completed waits and pending ages are also reported for the full horizon.",
        "Pending overdue share uses all in-scope initial and incoming referrals as its denominator. Future withdrawals are held at zero.",
        "The exam stress adds 35% demand for up to two weeks inside the horizon. Demand and staff shocks otherwise persist through the selected horizon.",
        "Costs and lead times are synthetic. Temporary capacity may start in week two or week three depending on the plan. Rebooking starts in week two.",
        f"The ranking uses the {OBJECTIVE_LABELS[request.objective].lower()} objective. Qualifying options come first. "
        "Ties consider guarded target attainment, worst pending overdue share, modeled cost and stable plan ID.",
    ]
    if request.constraints.budget_inr is None:
        assumptions.append("No budget cap was set, so the modeled cost does not exclude a plan.")
    if request.constraints.hiring_policy is None:
        assumptions.append("The default catalogue allows temporary staffing and contains zero permanent hiring options.")
    if isinstance(request, JobRequest) and request.search_depth == "deep" and work.untested:
        assumptions.append("The run covered an evenly spaced selection across feasible plan costs to stay within the compute budget.")
    analysis = Analytics(repository, request.scope)
    for result in [baseresult, *candidates]:
        receipt = analysis.proof(
            "scenario_comparison", result.plan.label,
            {"plan": result.plan.model_dump(mode="json"), "metrics": result.outcome.model_dump(mode="json"),
             "scenarios": [scenario.model_dump(mode="json") for scenario in result.scenarios],
             "cohorts": [cohort.model_dump(mode="json") for cohort in result.cohorts],
             "independent_check": outcomes.get(result.plan.id), "input_hash": work.input_hash, "seed": request.seed,
             "goal": target.model_dump(mode="json"), "constraints": request.constraints.model_dump(mode="json"),
             "ranking_objective": request.objective, "added_weekly_slots": result.added_weekly_slots,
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

    if deep:
        analysis.wait()
    measurable = [(value, option) for option in candidates
                  if (value := target_value(option.outcome, target)) is not None]
    closest = min(measurable, key=lambda pair: (max(0, pair[0] - target.value), -pair[1].target_fraction,
                                               pair[0], pair[1].plan.modeled_cost_inr, pair[1].plan.id), default=None)
    return SimulationResult(
        id=f"sim-{uuid4().hex}", target=target, baseline=baseresult, candidates=candidates,
        rejected=work.rejected, qualifying_plan_id=next((result.plan.id for result in candidates if result.eligible), None),
        focus_plan_id=work.focus_id,
        assumptions=assumptions, validation=validation, reverse=reverse, evidence=analysis.evidence,
        projected_start=snapshot.start, projected_end=snapshot.start + timedelta(days=target.horizon_weeks * 7 - 1),
        objective=request.objective, closest_plan_id=closest[1].plan.id if closest else None,
        planning_context=Context(
            scope=request.scope, target=request.target, constraints=request.constraints,
            scenario=request.scenario, baseline_version=request.baseline_version, objective=request.objective,
        ),
        run_meta=RunMetadata(
            dataset_version=repository.dataset.version, input_hash=work.input_hash, seed=request.seed,
            futures=len(inputs) + validated_futures, actual_runs=runs, planned_runs=work.planned_runs,
            catalogue_size=1 + len(work.plans) + work.untested + len(work.rejected),
            candidates_tested=len(candidates), feasible_untested=work.untested + len(work.plans) - len(candidates),
            elapsed_ms=round((perf_counter() - start) * 1000),
            mode="parallel" if deep else "preview", status="partial" if partial else "complete",
            search_depth=request.search_depth if isinstance(request, JobRequest) else "quick",
            opening_pending=sum(item.department in snapshot.selected for item in snapshot.pending),
            max_referrals_per_future=len(snapshot.pending) + max_arrivals,
            screening_futures=len(inputs), validation_futures=validated_futures,
        ),
    )


def store_result(repository: Repository, owner: str, result: SimulationResult) -> None:
    repository.save_batch("evidence", owner, ((item.id, item) for item in result.evidence))
    repository.save("simulation", result.id, owner, result)
