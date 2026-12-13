from datetime import datetime, timezone
from threading import Lock
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request

from ..schemas import Key
from .compare import TimeBudgetReached, catalogue, compare, prepare, store_result
from .contracts import Decision, DecisionRequest, JobRequest, JobStatus, Plan, PreviewRequest, RescueOptions, SimulationResult
from .jobs import Busy
from .rescue import rescue_options
from .window import Window, intervention_window


router = APIRouter(prefix="/api")
approval_lock = Lock()


def get_result(request: Request, id: Key) -> SimulationResult:
    stored = request.app.state.repository.get("simulation", id, request.state.owner)
    if stored is None:
        raise HTTPException(404, "This comparison is unavailable in the current workspace.")
    return SimulationResult.model_validate(stored)


@router.post("/simulations/preview", response_model=SimulationResult)
def preview(request: Request, payload: PreviewRequest):
    repository = request.app.state.repository
    try:
        result = compare(repository, prepare(repository, payload), timeout=5)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    except TimeBudgetReached as error:
        raise HTTPException(503, "The preview timed out. Try a shorter horizon.") from error
    store_result(repository, request.state.owner, result)
    return result


@router.post("/simulations/jobs", response_model=JobStatus, status_code=202)
def start_job(request: Request, payload: JobRequest):
    repository = request.app.state.repository
    try:
        work = prepare(repository, payload)
        return request.app.state.jobs.submit(request.state.owner, work)
    except Busy as error:
        raise HTTPException(409, str(error)) from error
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.get("/simulations/jobs/{id}", response_model=JobStatus)
def job(request: Request, id: Key):
    record = request.app.state.jobs.get(request.state.owner, id)
    if not record:
        raise HTTPException(404, "This run is unavailable in the current workspace.")
    return record


@router.post("/simulations/jobs/{id}/cancel", response_model=JobStatus)
def cancel(request: Request, id: Key):
    record = request.app.state.jobs.cancel(request.state.owner, id)
    if not record:
        raise HTTPException(404, "This run is unavailable in the current workspace.")
    return record


@router.get("/simulations/catalogue", response_model=list[Plan])
def plan_catalogue(weeks: int = 8):
    """The standard catalogue the model can test, so the screen can name the exact plan and cost."""
    if not 1 <= weeks <= 12:
        raise HTTPException(422, "Choose a horizon between 1 and 12 weeks.")
    return catalogue(weeks)


@router.get("/simulations/results/{id}", response_model=SimulationResult)
def result(request: Request, id: Key):
    return get_result(request, id)


@router.get("/simulations/results/{id}/rescue", response_model=RescueOptions)
def rescue(request: Request, id: Key, reference_id: Key | None = None):
    result = get_result(request, id)
    if result.run_meta.dataset_version != request.app.state.repository.dataset.version:
        raise HTTPException(422, "Run a comparison against the current dataset before exploring recovery options.")
    reference = get_result(request, reference_id) if reference_id is not None else None
    try:
        return rescue_options(result, reference)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error


@router.get("/simulations/results/{id}/window", response_model=Window)
def window(request: Request, id: Key, plan_id: Key):
    repo = request.app.state.repository
    try:
        analysis = intervention_window(repo, get_result(request, id), plan_id)
    except ValueError as error:
        raise HTTPException(422, str(error)) from error
    repo.save("evidence", analysis.evidence.id, request.state.owner, analysis.evidence)
    return analysis


@router.get("/decisions", response_model=list[Decision])
def decisions(request: Request):
    return request.app.state.repository.list_records("decision", request.state.owner)


@router.post("/decisions", response_model=Decision, status_code=201)
def draft(request: Request, payload: DecisionRequest):
    comparison = get_result(request, payload.result_id)
    if comparison.run_meta.dataset_version != request.app.state.repository.dataset.version:
        raise HTTPException(409, "This comparison used an earlier dataset. Run it again before saving a decision.")
    plan = next((entry for entry in comparison.candidates if entry.plan.id == payload.plan_id), None)
    if plan is None:
        raise HTTPException(422, "Choose a tested intervention from the comparison.")
    if payload.review_date < comparison.projected_start:
        raise HTTPException(422, "Choose a review date on or after the start of the planning horizon.")
    if comparison.run_meta.status != "complete":
        raise HTTPException(409, "This comparison did not finish. Run it again before saving a decision.")
    budget = comparison.planning_context.constraints.budget_inr if comparison.planning_context else None
    if budget is not None and plan.plan.modeled_cost_inr > budget:
        raise HTTPException(422, "The revised budget no longer covers this plan. Run the comparison again.")
    if payload.constraints is not None:
        limits = payload.constraints
        if limits.budget_inr is not None and plan.plan.modeled_cost_inr > limits.budget_inr:
            raise HTTPException(422, "The revised budget does not cover this plan. Test the new limits before drafting.")
        if limits.hiring_policy == "none" and plan.plan.temporary_staff:
            raise HTTPException(422, "The revised staffing rule excludes this plan. Test the new limits before drafting.")
    actions = []
    if plan.plan.temporary_staff:
        actions.append(
            f"Workforce planning prepares {plan.plan.temporary_staff} temporary routine positions for week {plan.plan.staffing_lead_weeks + 1}."
        )
    if plan.plan.recover_slots:
        actions.append("Scheduling operations prepares an advance-cancellation callback list for week two.")
    if plan.plan.expedite_intake:
        reduction = plan.plan.intake_reduction_pct or 45
        actions.append(f"Intake operations tests a {reduction}% reduction in administrative duration and records actual stage times.")
    actions.append(f"The {payload.owner_role} reviews first-wait, pending-age and completion evidence on the review date.")
    ids = set(plan.evidence_ids + comparison.baseline.evidence_ids)
    entry = Decision(
        id=f"dec-{uuid4().hex}", state="draft", request=payload, plan=plan,
        baseline=comparison.baseline.outcome, target=comparison.target, assumptions=comparison.assumptions,
        evidence=[item for item in comparison.evidence if item.id in ids],
        model_version=comparison.run_meta.model_version, dataset_version=comparison.run_meta.dataset_version,
        actions=actions, contingency="If pending overdue share or department access worsens, pause the proposal and review staffing, referral inflow and next available appointments.",
        created_at=datetime.now(timezone.utc),
    )
    request.app.state.repository.save("decision", entry.id, request.state.owner, entry)
    return entry


@router.get("/decisions/{id}", response_model=Decision)
def decision(request: Request, id: Key):
    stored = request.app.state.repository.get("decision", id, request.state.owner)
    if stored is None:
        raise HTTPException(404, "This decision is unavailable in the current workspace.")
    return Decision.model_validate(stored)


@router.post("/decisions/{id}/approve", response_model=Decision)
def approve(request: Request, id: Key):
    with approval_lock:
        entry = decision(request, id)
        if entry.state == "approved":
            return entry
        if not entry.plan.eligible:
            raise HTTPException(409, "Approval requires a completed Parallel Futures comparison that passes operational gates and the independent seed check.")
        if entry.dataset_version != request.app.state.repository.dataset.version:
            raise HTTPException(409, "This decision used an earlier dataset. Prepare a new draft before approval.")
        entry.state = "approved"
        entry.approved_at = datetime.now(timezone.utc)
        request.app.state.repository.save("decision", id, request.state.owner, entry)
        return entry
