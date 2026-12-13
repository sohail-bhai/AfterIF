from dataclasses import replace
from datetime import date
from statistics import mean
from threading import Event
from time import sleep

import pytest

from app.analytics import quantile, week_scope
from app.data.repository import Repository
from app.schemas import Constraints, Goal, Scenario
from app.simulation.compare import Cancelled, catalogue, compare, constant_flow_requirement, equity, prepare
from app.simulation.contracts import JobRequest, PlanFocus, PreviewRequest
from app.simulation.engine import Cohort, Run, Snapshot, Ticket, future, simulate
from app.simulation.jobs import LocalJobs


def test_analytic_rewind_and_tail_examples():
    assert [300 + 4 * (140 - cap) for cap in [100, 120, 140, 160]] == [460, 380, 300, 220]
    assert constant_flow_requirement(300, 140, 100, 8) == 165
    a = [10] * 80 + [30] * 20
    b = [10] * 50 + [18] * 50
    assert mean(a) == mean(b) == 14
    assert (sum(wait > 21 for wait in a), sum(wait > 21 for wait in b)) == (20, 0)
    assert (quantile(a, .9), quantile(b, .9)) == (30, 18)


def small_snapshot():
    return Snapshot(
        start=date(2026, 12, 7), pending=(Ticket(1, "eng", -12, 0, 0), Ticket(2, "eng", -5, 0, 0)),
        weekday_slots=((1,), (1,), (1,), (1,), (1,), (), ()),
        weekday_arrivals=(0, 0, 0, 0, 0, 0, 0), departments=("eng",), weights=(1,),
        turnaround={"eng": (2,)}, show_rate=1.0, advance_rate=0.0, selected=frozenset({"eng"}),
        arrivals_per_week=0, first_visits_per_week=5,
    )


def test_capacity_conservation_no_staff_no_demand_and_cancellation():
    baseline = catalogue(1)[0]
    snapshot = small_snapshot()
    normal = future(snapshot, Scenario(), 74, 1, noisy=False)
    result = simulate(snapshot, normal, baseline).outcome
    assert result.served + result.pending == 2
    assert (result.served, result.unused_slots, result.arrivals) == (2, 3, 0)
    shortage = future(snapshot, Scenario(name="custom", staff_unavailable=1), 74, 1, noisy=False)
    outcome = simulate(snapshot, shortage, baseline).outcome
    assert (outcome.served, outcome.pending, outcome.available_slots) == (0, 2, 0)
    assert outcome.median_wait_days is None
    delayed = next(plan for plan in catalogue(1) if plan.temporary_staff and not plan.expedite_intake and not plan.recover_slots)
    assert simulate(snapshot, normal, delayed).outcome == result
    no_attendance = simulate(replace(snapshot, show_rate=0.0, advance_rate=1.0), normal, baseline).outcome
    assert no_attendance.served == 0
    assert no_attendance.pending == 2
    empty = simulate(replace(snapshot, pending=()), normal, baseline).outcome
    assert empty.served == empty.pending == 0


def test_zero_budget_comparison_and_paired_reproducibility(tmp_path):
    repo = Repository(tmp_path / "model.sqlite3")
    kwargs = dict(target=Goal(metric="backlog_end", value=100), scope=week_scope(repo.dataset.as_of),
                  baseline_version=repo.dataset.version, constraints=Constraints(budget_inr=0, hiring_policy="none"))
    empty = compare(repo, prepare(repo, PreviewRequest(**kwargs)))
    assert len(empty.rejected) == 19
    assert not empty.candidates
    assert empty.run_meta.actual_runs == 1
    assert empty.reverse.required_weekly == 192
    kwargs["constraints"] = Constraints(budget_inr=200_000)
    request = JobRequest(**kwargs, samples_per_plan=2, max_candidates=3,
                         scenario_set=[Scenario(), Scenario(name="combined")])
    work = prepare(repo, request)
    first = compare(repo, work)
    second = compare(repo, work)
    assert first.run_meta.actual_runs == work.planned_runs == second.run_meta.actual_runs
    assert first.run_meta.feasible_untested > 0
    assert first.run_meta.input_hash == second.run_meta.input_hash
    assert first.baseline.outcome == second.baseline.outcome
    assert [item.outcome for item in first.candidates] == [item.outcome for item in second.candidates]
    assert first.baseline.scenarios[1].outcome.arrivals > first.baseline.scenarios[0].outcome.arrivals
    assert first.baseline.scenarios[1].outcome.available_slots < first.baseline.scenarios[0].outcome.available_slots
    for plan in first.candidates:
        assert [s.outcome.arrivals for s in plan.scenarios] == [s.outcome.arrivals for s in first.baseline.scenarios]


def test_equity_flags_harm_and_small_samples_separately():
    snapshot = small_snapshot()
    outcome = simulate(snapshot, future(snapshot, Scenario(), 74, 1, noisy=False), catalogue(1)[0]).outcome
    base = Run(outcome, {"eng": Cohort(80, 20, 80, 15), "arts": Cohort(9, 12, 60, 5)})
    plan = Run(outcome, {"eng": Cohort(80, 24, 76, 17), "arts": Cohort(12, 12, 60, 5)})
    comparison = equity([plan], [base], {"eng": "Engineering", "arts": "Arts"})
    assert [item.status for item in comparison] == ["fail", "not_assessed"]


def test_selected_solution_narrows_the_comparison(tmp_path):
    repo = Repository(tmp_path / "focus.sqlite3")
    shared = dict(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                  baseline_version=repo.dataset.version,
                  constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"))
    scenarios = [Scenario(), Scenario(name="high_demand")]
    focused = JobRequest(**shared, focus=PlanFocus(recover_slots=True), samples_per_plan=2, scenario_set=scenarios)
    work = prepare(repo, focused)
    assert [plan.id for plan in work.plans] == [next(plan.id for plan in catalogue(8) if plan.recover_slots
                                                   and not plan.temporary_staff and not plan.expedite_intake)]
    result = compare(repo, work)
    assert result.focus_plan_id == work.plans[0].id
    assert [item.plan.id for item in result.candidates] == [work.plans[0].id]
    assert (result.candidates[0].plan.recover_slots, result.candidates[0].plan.temporary_staff) == (True, 0)
    assert result.run_meta.planned_runs == work.planned_runs == result.run_meta.actual_runs
    broad = compare(repo, prepare(repo, JobRequest(**shared, samples_per_plan=2, scenario_set=scenarios)))
    assert broad.focus_plan_id is None
    # The focused run keeps the same paired futures and baseline as the broad comparison.
    assert [item.outcome for item in result.baseline.scenarios] == [item.outcome for item in broad.baseline.scenarios]
    matched = next(item for item in broad.candidates if item.plan.id == result.focus_plan_id)
    assert matched.outcome == result.candidates[0].outcome


def test_deep_selected_solution_uses_the_earliest_start_variant(tmp_path):
    repo = Repository(tmp_path / "focus-deep.sqlite3")
    request = JobRequest(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                         baseline_version=repo.dataset.version,
                         constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"),
                         focus=PlanFocus(temporary_staff=2), samples_per_plan=2, search_depth="deep")
    work = prepare(repo, request)
    variants = [plan for plan in catalogue(8, expanded=True) if plan.temporary_staff == 2
                and not plan.expedite_intake and not plan.recover_slots]
    assert len(variants) > 1
    chosen = next(plan for plan in work.plans if plan.id == work.focus_id)
    assert chosen.lead_weeks == min(plan.lead_weeks for plan in variants)
    assert chosen.modeled_cost_inr == max(plan.modeled_cost_inr for plan in variants)
    result = compare(repo, work)
    assert result.focus_plan_id == chosen.id
    assert result.candidates[0].plan == chosen


def test_deep_selected_solution_keeps_the_offered_intensity(tmp_path):
    repo = Repository(tmp_path / "focus-intensity.sqlite3")
    shared = dict(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                  baseline_version=repo.dataset.version,
                  constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"), samples_per_plan=2,
                  search_depth="deep")
    expanded = catalogue(8, expanded=True)
    assert {plan.recovery_pct for plan in expanded if plan.recover_slots} == {25, 50, 75}
    assert {plan.intake_reduction_pct for plan in expanded if plan.expedite_intake} == {20, 45, 55}

    recovery = prepare(repo, JobRequest(**shared, focus=PlanFocus(recover_slots=True, recovery_pct=50)))
    chosen = next(plan for plan in expanded if plan.id == recovery.focus_id)
    assert (chosen.recovery_pct, chosen.temporary_staff, chosen.expedite_intake) == (50, 0, False)

    intake = prepare(repo, JobRequest(**shared, focus=PlanFocus(expedite_intake=True, intake_reduction_pct=45)))
    chosen = next(plan for plan in expanded if plan.id == intake.focus_id)
    assert (chosen.intake_reduction_pct, chosen.recover_slots) == (45, False)


def test_selected_catalogue_plan_id_is_exact(tmp_path):
    repo = Repository(tmp_path / "focus-plan-id.sqlite3")
    expanded = catalogue(8, expanded=True)
    chosen = next(plan for plan in expanded if plan.temporary_staff == 2 and plan.intake_reduction_pct == 20
                  and not plan.recover_slots and plan.staffing_lead_weeks == 2)
    request = JobRequest(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                         baseline_version=repo.dataset.version, samples_per_plan=2, search_depth="deep",
                         constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"),
                         focus=PlanFocus(plan_id=chosen.id, temporary_staff=2, expedite_intake=True,
                                         intake_reduction_pct=20))
    work = prepare(repo, request)
    assert work.focus_id == chosen.id
    assert [plan.id for plan in work.plans] == [chosen.id]


def test_no_budget_cap_keeps_expensive_plans(tmp_path):
    repo = Repository(tmp_path / "no-cap.sqlite3")
    shared = dict(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                  baseline_version=repo.dataset.version, constraints=Constraints(hiring_policy="no_permanent"))
    unlimited = prepare(repo, PreviewRequest(**shared))
    capped = prepare(repo, PreviewRequest(**{**shared, "constraints": Constraints(budget_inr=1_000, hiring_policy="none")}))
    assert len(unlimited.plans) == 19
    assert not unlimited.rejected
    assert not capped.plans
    expensive = max(plan.modeled_cost_inr for plan in catalogue(8))
    assert expensive > 200_000


def test_selected_solution_reports_a_static_exclusion(tmp_path):
    repo = Repository(tmp_path / "focus-rejected.sqlite3")
    request = JobRequest(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                         baseline_version=repo.dataset.version, constraints=Constraints(budget_inr=1_000, hiring_policy="none"),
                         focus=PlanFocus(temporary_staff=4), samples_per_plan=2)
    work = prepare(repo, request)
    assert not work.plans
    assert [item.plan.id for item in work.rejected] == [work.focus_id]
    result = compare(repo, work)
    assert result.focus_plan_id == work.focus_id
    assert not result.candidates
    assert result.rejected[0].reasons


def test_selected_solution_needs_an_intervention(tmp_path):
    repo = Repository(tmp_path / "focus-empty.sqlite3")
    with pytest.raises(ValueError):
        PreviewRequest(target=Goal(metric="median_first_wait_days", value=20), scope=week_scope(repo.dataset.as_of),
                       baseline_version=repo.dataset.version, focus=PlanFocus())


def test_job_cancellation_is_persisted(tmp_path, monkeypatch):
    from app.simulation import jobs

    started = Event()

    def controlled(repository, work, *, progress, cancelled):
        started.set()
        progress(1)
        while not cancelled():
            sleep(.01)
        raise Cancelled

    monkeypatch.setattr(jobs, "compare", controlled)
    repo = Repository(tmp_path / "cancel.sqlite3")
    request = JobRequest(target=Goal(metric="backlog_end", value=100), scope=week_scope(repo.dataset.as_of),
                         baseline_version=repo.dataset.version)
    worker = LocalJobs(repo)
    try:
        job = worker.submit("owner", prepare(repo, request))
        assert started.wait(timeout=2)
        assert worker.cancel("different", job.id) is None
        worker.cancel("owner", job.id)
    finally:
        worker.close()
    status = worker.get("owner", job.id)
    assert status.status == "cancelled" and status.processed == 1


def test_custom_scenario_parameters_are_recorded_on_results(tmp_path):
    repo = Repository(tmp_path / "custom-params.sqlite3")
    request = JobRequest(
        target=Goal(metric="median_first_wait_days", value=20),
        scope=week_scope(repo.dataset.as_of),
        baseline_version=repo.dataset.version,
        constraints=Constraints(budget_inr=200_000, hiring_policy="no_permanent"),
        scenario_set=[Scenario(name="normal"), Scenario(name="custom", demand_increase_pct=40, staff_unavailable=1)],
        samples_per_plan=2,
        focus=PlanFocus(recover_slots=True, recovery_pct=50),
    )
    saved = compare(repo, prepare(repo, request))
    custom_baseline = next(item for item in saved.baseline.scenarios if item.name == "custom")
    assert custom_baseline.demand_increase_pct == 40
    assert custom_baseline.staff_unavailable == 1
    custom_plan = next(item for item in saved.candidates[0].scenarios if item.name == "custom")
    assert custom_plan.demand_increase_pct == 40
    assert custom_plan.staff_unavailable == 1
