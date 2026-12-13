import pytest

from app.analytics import week_scope
from app.data.repository import Repository
from app.schemas import Constraints, Goal, Scenario
from app.simulation.compare import catalogue, compare, prepare, static_rejections
from app.simulation.contracts import JobRequest
from app.simulation.rescue import rescue_options


def request_for(repository, budget, **limits):
    return JobRequest(
        target=Goal(metric="median_first_wait_days", value=20),
        scope=week_scope(repository.dataset.as_of),
        baseline_version=repository.dataset.version,
        constraints=Constraints(budget_inr=budget, **limits),
        scenario_set=[Scenario(name="normal"), Scenario(name="high_demand")],
    )


def test_rescue_quotes_only_the_plan_cost_and_preserves_checks(tmp_path):
    repository = Repository(tmp_path / "rescue.sqlite3")
    original = compare(repository, prepare(repository, request_for(repository, 200_000, hiring_policy="no_permanent")))
    tighter_request = request_for(repository, 185_000, hiring_policy="no_permanent")
    tighter = compare(repository, prepare(repository, tighter_request))
    assert tighter.qualifying_plan_id is None
    options = {item.kind: item for item in rescue_options(tighter, original).options}
    assert set(options) == {"budget", "timeline", "goal", "staffing"}
    budget = options["budget"]
    assert budget.plan_id == original.qualifying_plan_id
    assert budget.value == 192_250 and budget.validated_before and budget.evidence_ids
    assert any(item.plan.id == budget.plan_id for item in tighter.rejected)
    assert options["goal"].value == 21
    assert options["timeline"].value == 9 and not options["timeline"].validated_before
    timeline = next(plan for plan in catalogue(9) if plan.id == options["timeline"].plan_id)
    assert options["timeline"].repriced_cost_inr == timeline.modeled_cost_inr == 183_000
    assert not static_rejections(timeline, tighter_request.constraints, 9)
    assert options["staffing"].value is None and not options["staffing"].validated_before
    with pytest.raises(ValueError, match="no qualifying plan"):
        rescue_options(original)


def test_budget_rescue_never_bypasses_a_hiring_or_lead_time_limit(tmp_path):
    repository = Repository(tmp_path / "restricted.sqlite3")
    requested = request_for(repository, 9_000, hiring_policy="none", max_temporary_staff=0, max_lead_weeks=0)
    saved = compare(repository, prepare(repository, requested))
    assert not saved.candidates
    proposal, = rescue_options(saved).options
    assert proposal.kind == "budget" and proposal.value == 18_000 and not proposal.validated_before
    plan = next(entry.plan for entry in saved.rejected if entry.plan.id == proposal.plan_id)
    repriced = requested.constraints.model_copy(update={"budget_inr": int(proposal.value)})
    assert plan.temporary_staff == 0 and plan.lead_weeks == 0
    assert not static_rejections(plan, repriced, requested.target.horizon_weeks)


def test_unlimited_budget_rescue_never_invents_a_budget_cap(tmp_path):
    repository = Repository(tmp_path / "unlimited.sqlite3")
    request = JobRequest(
        target=Goal(metric="median_first_wait_days", value=10),
        scope=week_scope(repository.dataset.as_of),
        baseline_version=repository.dataset.version,
        constraints=Constraints(budget_inr=None, hiring_policy="no_permanent"),
        scenario_set=[Scenario(name="normal"), Scenario(name="high_demand")],
        samples_per_plan=2,
    )
    saved = compare(repository, prepare(repository, request))
    assert saved.qualifying_plan_id is None
    assert not saved.rejected
    options = rescue_options(saved)
    assert options.effective_budget_inr is None
    assert all(item.kind != "budget" for item in options.options)


def test_zero_budget_keeps_zero_funding_and_quotes_cheapest_feasible_plan(tmp_path):
    repository = Repository(tmp_path / "zero-budget.sqlite3")
    request = JobRequest(
        target=Goal(metric="median_first_wait_days", value=20),
        scope=week_scope(repository.dataset.as_of),
        baseline_version=repository.dataset.version,
        constraints=Constraints(budget_inr=0, hiring_policy="no_permanent"),
        scenario_set=[Scenario(name="normal"), Scenario(name="high_demand")],
        samples_per_plan=2,
    )
    saved = compare(repository, prepare(repository, request))
    assert not saved.candidates
    assert len(saved.rejected) == 19
    options = rescue_options(saved)
    assert options.effective_budget_inr == 0
    budget = next(item for item in options.options if item.kind == "budget")
    assert budget.value == 14_250
    assert not budget.validated_before
