from app.analytics import week_scope
from app.data.repository import Repository
from app.planner import classify
from app.schemas import ChatRequest, Constraints, Context, Goal, Scenario
from app.simulation.compare import compare, prepare, ranking_key, target_value
from app.simulation.contracts import JobRequest


def test_objective_and_staffing_cap_survive_a_goal_followup(tmp_path):
    repo = Repository(tmp_path / "objectives.sqlite3")
    original = Context(scope=week_scope(repo.dataset.as_of), baseline_version=repo.dataset.version)
    first = classify(ChatRequest(
        message="Get P90 below 30 days within eight weeks with a budget of ₹2 lakh and at most three temporary staff."
    ), original, "investigate", repo)
    assert first.context.target.metric == "p90_wait_days"
    assert first.context.constraints.max_temporary_staff == 3
    next = classify(ChatRequest(message="Rank by lowest cost."), first.context, "decision", repo)
    assert next.context.objective == "minimum_cost"
    assert next.context.target == first.context.target
    assert next.context.constraints == first.context.constraints
    backlog = classify(ChatRequest(message="How much additional capacity to reduce backlog to 100 in 8 weeks?"),
                       original, "investigate", repo)
    assert backlog.context.objective == "least_added_capacity"
    assert backlog.context.target.metric == "backlog_end"
    overdue = classify(ChatRequest(message="Reduce overdue-rate to 15% within six weeks."), original, "investigate", repo)
    assert overdue.context.target.metric == "overdue_rate"
    assert overdue.context.target.horizon_weeks == 6


def test_objectives_rank_measured_options_and_keep_guardrails(tmp_path):
    repo = Repository(tmp_path / "rankings.sqlite3")
    request = JobRequest(
        target=Goal(metric="median_first_wait_days", value=25), scope=week_scope(repo.dataset.as_of),
        constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"),
        baseline_version=repo.dataset.version, scenario_set=[Scenario(), Scenario(name="high_demand")],
    )
    result = compare(repo, prepare(repo, request))
    assert result.qualifying_plan_id
    assert result.candidates[0].eligible
    for objective in ("minimum_cost", "best_outcome", "least_added_capacity"):
        alternate = request.model_copy(update={"objective": objective})
        assert prepare(repo, request).input_hash != prepare(repo, alternate).input_hash
        ranked = sorted(result.candidates, key=lambda item: ranking_key(item, alternate))
        assert ranked[0].eligible
        eligible = [item for item in ranked if item.eligible]
        if objective == "minimum_cost":
            assert ranked[0].plan.modeled_cost_inr == min(item.plan.modeled_cost_inr for item in eligible)
        elif objective == "best_outcome":
            assert target_value(ranked[0].outcome, request.target) == min(target_value(item.outcome, request.target)
                                                                          for item in eligible)
        else:
            assert ranked[0].added_weekly_slots == min(item.added_weekly_slots for item in eligible)

    impossible = request.model_copy(update={"target": Goal(metric="median_first_wait_days", value=1)})
    constrained = compare(repo, prepare(repo, impossible))
    assert constrained.qualifying_plan_id is None
    closest = next(item for item in constrained.candidates if item.plan.id == constrained.closest_plan_id)
    assert closest.outcome.final_four_week_median_days == min(
        item.outcome.final_four_week_median_days for item in constrained.candidates
    )
