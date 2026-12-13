from app.analytics import week_scope
from app.data.repository import Repository
from app.schemas import Constraints, Goal, Scenario
from app.simulation.compare import MAX_PLANNED_RUNS, catalogue, compare, prepare
from app.simulation.contracts import JobRequest


def request_for(repository, **kwargs):
    return JobRequest(
        target=Goal(metric="median_first_wait_days", value=20),
        scope=week_scope(repository.dataset.as_of), baseline_version=repository.dataset.version, **kwargs,
    )


def test_expanded_catalogue_distinguishes_intensity_timing_and_cost():
    plans = catalogue(8, expanded=True)
    assert len(catalogue(8)) == 20
    assert len(plans) == len({item.id for item in plans}) == 144
    assert {item.intake_reduction_pct for item in plans} == {0, 20, 45, 55}
    assert {item.recovery_pct for item in plans} == {0, 25, 50, 75}
    simple = [item for item in plans if item.temporary_staff == 1 and not (item.expedite_intake or item.recover_slots)]
    assert [(item.staffing_lead_weeks, item.modeled_cost_inr) for item in simple] == [(1, 44_500), (2, 39_000)]


def test_bounded_search_counts_and_conserved_paired_trajectories(tmp_path):
    repository = Repository(tmp_path / "search.sqlite3")
    tight = prepare(repository, request_for(
        repository, search_depth="deep", samples_per_plan=16, constraints=Constraints(budget_inr=200_000),
    ))
    assert tight.planned_runs <= MAX_PLANNED_RUNS
    assert tight.untested > 0
    assert tight.rejected
    assert len(tight.plans) + len(tight.rejected) + tight.untested + 1 == 144
    limited = prepare(repository, request_for(
        repository, search_depth="deep", samples_per_plan=2, max_candidates=23, scenario_set=[Scenario()],
        constraints=Constraints(budget_inr=200_000),
    ))
    assert limited.planned_runs == 51
    output = compare(repository, limited)
    assert output.run_meta.actual_runs == 51
    assert output.run_meta.candidates_tested == 23
    assert output.run_meta.screening_futures == 2 and output.run_meta.validation_futures == 1
    assert output.run_meta.max_referrals_per_future > output.run_meta.opening_pending == 516
    baseline = output.baseline.scenarios[0]
    for plan in output.candidates:
        scenario = plan.scenarios[0]
        assert scenario.queue[0].pending == baseline.queue[0].pending
        assert scenario.queue[-1].pending == scenario.outcome.pending
        assert scenario.outcome.arrivals == baseline.outcome.arrivals
        assert all(point.p10 <= point.p90 for point in scenario.queue)


def test_staffing_delay_and_hiring_policy_are_enforced(tmp_path):
    repository = Repository(tmp_path / "lead.sqlite3")
    plan = prepare(repository, request_for(
        repository, search_depth="deep", constraints=Constraints(hiring_policy="none", max_lead_weeks=0),
    ))
    assert all(item.temporary_staff == 0 and item.lead_weeks == 0 for item in plan.plans)
    assert any("The hiring constraint also excludes temporary staff." in item.reasons for item in plan.rejected)
    assert any("Lead time exceeds the implementation deadline." in item.reasons for item in plan.rejected)
