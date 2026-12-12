from math import ceil

from ..schemas import Constraints
from .compare import DEFAULT_BUDGET, catalogue, static_rejections, target_value
from .contracts import MODEL_VERSION, PlanResult, RescueOption, RescueOptions, SimulationResult


def budget_option(result: SimulationResult, constraints: Constraints, budget: int,
                  reference: SimulationResult | None) -> RescueOption | None:
    weeks = result.target.horizon_weeks
    earlier = {}
    if reference and reference.planning_context and result.planning_context and (
        reference.run_meta.mode == "parallel" and reference.run_meta.status == "complete"
        and reference.run_meta.model_version == result.run_meta.model_version
        and reference.run_meta.dataset_version == result.run_meta.dataset_version
        and reference.planning_context.scope == result.planning_context.scope
        and reference.target.horizon_weeks == weeks
    ):
        earlier = {entry.plan.id: entry for entry in reference.candidates if entry.eligible}
    fits = []
    for entry in result.rejected:
        plan = entry.plan
        cost = plan.modeled_cost_inr
        if cost > budget and not static_rejections(plan, constraints.model_copy(update={"budget_inr": cost}), weeks):
            saved = earlier.get(plan.id)
            fits.append((plan, saved if saved and saved.plan == plan else None))
    if not fits:
        return None
    plan, saved = min(fits, key=lambda item: (item[1] is None, item[0].modeled_cost_inr, item[0].id))
    return RescueOption(
        kind="budget", value=plan.modeled_cost_inr, plan_id=plan.id, validated_before=saved is not None,
        evidence_ids=saved.evidence_ids if saved else [],
        explanation="This cap covers the modeled cost of this plan and clears its budget exclusion.",
        tradeoff="The increase is specific to this plan. Qualification depends on the rerun under the revised budget.",
    )


def timeline_option(result: SimulationResult, constraints: Constraints, tested: list[PlanResult]) -> RescueOption | None:
    current = result.target.horizon_weeks
    for weeks in range(current + 1, min(current + 2, 12) + 1):
        priced = {plan.id: plan for plan in catalogue(weeks, expanded=result.run_meta.search_depth == "deep")
                  if not static_rejections(plan, constraints, weeks)}
        signals = []
        for entry in tested:
            if entry.plan.id not in priced or not entry.scenarios:
                continue
            weakest = min(entry.scenarios, key=lambda sample: (sample.target_fraction, sample.name == "normal"))
            points = weakest.queue or []
            if len(points) >= 2 and points[-1].week == current and points[-2].week == current - 1:
                reduction = points[-2].pending - points[-1].pending
                if reduction > 0:
                    signals.append((reduction, weakest.label, entry))
        if signals:
            reduction, label, entry = max(signals, key=lambda item: (item[0], item[2].plan.id))
            return RescueOption(
                kind="timeline", value=weeks, plan_id=entry.plan.id, repriced_cost_inr=priced[entry.plan.id].modeled_cost_inr,
                evidence_ids=entry.evidence_ids,
                explanation=f"The queue under {label} shrank by {reduction:.1f} referrals in the last modeled week. "
                            f"The repriced {weeks}-week plan fits the current limits.",
                tradeoff="More time may let the queue clear further. The added weeks can raise costs, and all outcomes need a rerun.",
            )
        delayed = next((item.plan for item in result.rejected if item.plan.lead_weeks >= current and item.plan.id in priced), None)
        if delayed:
            return RescueOption(
                kind="timeline", value=weeks, plan_id=delayed.id, repriced_cost_inr=priced[delayed.id].modeled_cost_inr,
                explanation="The longer horizon gives this plan time to start, and its repriced cost fits the current limits.",
                tradeoff="An earlier result has no modeled outcomes for this plan. The longer run must establish service performance.",
            )
    return None


def goal_option(result: SimulationResult, tested: list[PlanResult]) -> RescueOption | None:
    target = result.target
    upper_limit = 100 if target.metric == "overdue_rate" else 50_000
    choices = []
    for entry in tested:
        if not any(check.name in {"Effectiveness", "Resilience"} and check.status == "fail" for check in entry.guardrails):
            continue
        values = [target_value(sample.outcome, target) for sample in entry.scenarios]
        if not values or any(value is None for value in values):
            continue
        observed = max(value for value in values if value is not None)
        proposed = ceil(observed)
        if observed > target.value and proposed <= upper_limit:
            choices.append((proposed, observed, entry))
    if not choices:
        return None
    proposed, observed, entry = min(choices, key=lambda item: (item[0], item[2].plan.modeled_cost_inr))
    shown = f"{observed:g}"
    unit = {"median_first_wait_days": " days", "p90_wait_days": " days", "backlog_end": " referrals", "overdue_rate": "%"}[target.metric]
    return RescueOption(
        kind="goal", value=proposed, plan_id=entry.plan.id, evidence_ids=entry.evidence_ids,
        explanation=f"The highest scenario average for this plan was {shown}{unit}. The proposed goal covers that average.",
        tradeoff="This accepts a less ambitious outcome. Individual runs may still miss the target or another operational check.",
    )


def rescue_options(result: SimulationResult, reference: SimulationResult | None = None) -> RescueOptions:
    if (result.run_meta.mode != "parallel" or result.run_meta.status != "complete" or not result.planning_context
            or result.run_meta.model_version != MODEL_VERSION or any(entry.eligible for entry in result.candidates)):
        raise ValueError("Decision Rescue requires a completed parallel run with no qualifying plan and current model settings.")
    constraints = result.planning_context.constraints
    budget = constraints.budget_inr if constraints.budget_inr is not None else DEFAULT_BUDGET
    tested = [
        entry for entry in result.candidates
        if {check.name for check in entry.guardrails if check.status == "pass"} >= {"Equity", "Feasibility"}
    ]
    options = [
        budget_option(result, constraints, budget, reference),
        timeline_option(result, constraints, tested),
        goal_option(result, tested),
    ]
    if result.run_meta.search_depth == "standard":
        weeks = result.target.horizon_weeks
        expanded = [plan for plan in catalogue(weeks, expanded=True)[1:] if not static_rejections(plan, constraints, weeks)]
        if len(expanded) > len(result.candidates) + result.run_meta.feasible_untested:
            staffing = any(plan.temporary_staff for plan in expanded)
            options.append(RescueOption(
                kind="staffing",
                explanation=f"The wider catalogue contains {len(expanded)} statically feasible combinations of "
                            + ("temporary staffing, intake and slot recovery." if staffing else "intake and slot recovery."),
                tradeoff="Keep the current staffing limits. This takes more computation, and the search limits may sample only part of the catalogue.",
            ))
    return RescueOptions(effective_budget_inr=budget, options=[option for option in options if option is not None])
