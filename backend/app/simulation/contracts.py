from datetime import date, datetime
from typing import Literal

from pydantic import Field, model_validator

from ..schemas import Constraints, Context, Contract, DecisionObjective, Evidence, Goal, Key, Scenario, Scope


MODEL_VERSION = "routine-queue-v2"
OBJECTIVE_LABELS = {
    "robust": "Most resilient",
    "minimum_cost": "Lowest qualifying cost",
    "best_outcome": "Best target outcome",
    "least_added_capacity": "Fewest added weekly slots",
}
SCENARIO_NAMES = {
    "normal": "Normal", "high_demand": "Demand +20%", "exams": "Exam period",
    "staff_shortage": "Two staff unavailable", "combined": "Demand +20% and two staff unavailable",
    "custom": "Custom stress",
}


class PlanFocus(Contract):
    """One operational solution the leader selected before testing.

    The intensity fields name the exact catalogue variant that the screen offered. Without them a
    deep search could select a different recovery or intake level that carries the same flags.
    """

    temporary_staff: int = Field(default=0, ge=0, le=4)
    expedite_intake: bool = False
    recover_slots: bool = False
    intake_reduction_pct: int | None = Field(default=None, ge=0, le=100)
    recovery_pct: int | None = Field(default=None, ge=0, le=100)
    plan_id: Key | None = None

    @model_validator(mode="after")
    def selects_an_intervention(self):
        if not (self.temporary_staff or self.expedite_intake or self.recover_slots):
            raise ValueError("The selected solution needs at least one operational change.")
        return self


class PreviewRequest(Contract):
    target: Goal
    scope: Scope
    constraints: Constraints = Field(default_factory=Constraints)
    scenario: Scenario = Field(default_factory=Scenario)
    baseline_version: Key
    seed: int = Field(default=74, ge=0, le=2**31 - 1)
    objective: DecisionObjective = "robust"
    focus: PlanFocus | None = None


class JobRequest(PreviewRequest):
    scenario_set: list[Scenario] = Field(
        default_factory=lambda: [Scenario(name=name) for name in SCENARIO_NAMES if name != "custom"],
        min_length=1, max_length=6,
    )
    search_depth: Literal["standard", "deep"] = "standard"
    samples_per_plan: int = Field(default=4, ge=2, le=16)
    max_candidates: int | None = Field(default=None, ge=1, le=143)

    @model_validator(mode="after")
    def no_duplicate_scenarios(self):
        names = {scenario.name for scenario in self.scenario_set}
        if len(names) != len(self.scenario_set):
            raise ValueError("Select each scenario at most once.")
        if self.search_depth == "standard" and self.samples_per_plan > 12:
            raise ValueError("Standard supports up to 12 samples per scenario. Deep supports up to 16.")
        return self


class Plan(Contract, frozen=True):
    id: Key
    label: str
    temporary_staff: int
    expedite_intake: bool
    recover_slots: bool
    modeled_cost_inr: int
    lead_weeks: int
    intake_reduction_pct: int | None = Field(default=None, ge=0, le=100)
    recovery_pct: int | None = Field(default=None, ge=0, le=100)
    staffing_lead_weeks: int = Field(default=1, ge=0, le=12)

    @property
    def intake_multiplier(self) -> float:
        reduction = self.intake_reduction_pct
        return (100 - reduction) / 100 if reduction is not None else .55 if self.expedite_intake else 1

    @property
    def recovery_probability(self) -> float:
        recovery = self.recovery_pct
        return recovery / 100 if recovery is not None else .5 if self.recover_slots else 0


class Outcome(Contract):
    arrivals: float
    served: float
    pending: float
    pending_over_21: float
    pending_p90_days: float | None
    mean_wait_days: float | None
    median_wait_days: float | None
    p90_wait_days: float | None
    final_four_week_median_days: float | None
    final_four_week_p90_days: float | None
    completed_over_21: float
    completion_rate: float
    overdue_rate: float
    available_slots: float
    unused_slots: float
    utilization_pct: float | None


class QueuePoint(Contract):
    week: int
    pending: float
    p10: float | None = None
    p90: float | None = None


class ScenarioResult(Contract):
    name: Key
    label: str
    samples: int
    target_fraction: float
    outcome: Outcome
    queue: list[QueuePoint] = Field(default_factory=list)
    demand_increase_pct: float | None = None
    staff_unavailable: int | None = None


class Guardrail(Contract):
    name: Literal["Effectiveness", "Feasibility", "Equity", "Resilience", "Evidence"]
    status: Literal["pass", "fail", "not_assessed"]
    threshold: str
    explanation: str
    evidence_ids: list[Key] = Field(default_factory=list)


class CohortComparison(Contract):
    department: Key
    label: str
    status: Literal["pass", "fail", "not_assessed"]
    largest_p90_increase_days: float | None
    largest_completion_drop_pp: float | None
    largest_overdue_increase_pp: float | None
    paired_runs: int | None = None
    baseline_p90_days: float | None = None
    plan_p90_days: float | None = None


class PlanResult(Contract):
    plan: Plan
    outcome: Outcome
    scenarios: list[ScenarioResult]
    target_fraction: float
    worst_overdue_rate: float
    final_median_band: list[float | None]
    guardrails: list[Guardrail] = Field(default_factory=list)
    cohorts: list[CohortComparison] = Field(default_factory=list)
    eligible: bool = False
    evidence_ids: list[Key] = Field(default_factory=list)
    added_weekly_slots: float | None = None


class Rejected(Contract):
    plan: Plan
    reasons: list[str]


class Reverse(Contract):
    required_weekly: int
    additional_weekly: int
    historic_weekly: float
    intake_weekly: float
    opening_pending: int
    evidence_ids: list[Key]


class RunMetadata(Contract):
    model_version: Key = MODEL_VERSION
    dataset_version: Key
    input_hash: str
    seed: int
    futures: int
    actual_runs: int
    planned_runs: int
    catalogue_size: int
    candidates_tested: int
    feasible_untested: int
    elapsed_ms: int
    mode: Literal["preview", "parallel"]
    status: Literal["complete", "partial"]
    search_depth: Literal["quick", "standard", "deep"] | None = None
    opening_pending: int | None = None
    max_referrals_per_future: int | None = None
    screening_futures: int | None = None
    validation_futures: int | None = None


class SimulationResult(Contract):
    id: Key
    target: Goal
    baseline: PlanResult
    candidates: list[PlanResult]
    rejected: list[Rejected]
    qualifying_plan_id: Key | None
    focus_plan_id: Key | None = None
    assumptions: list[str]
    validation: str
    reverse: Reverse | None = None
    evidence: list[Evidence]
    run_meta: RunMetadata
    projected_start: date
    projected_end: date
    planning_context: Context | None = None
    objective: DecisionObjective = "robust"
    closest_plan_id: Key | None = None


class RescueOption(Contract):
    kind: Literal["budget", "timeline", "goal", "staffing"]
    value: float | None = None
    plan_id: Key | None = None
    repriced_cost_inr: int | None = None
    validated_before: bool = False
    evidence_ids: list[Key] = Field(default_factory=list)
    explanation: str
    tradeoff: str


class RescueOptions(Contract):
    effective_budget_inr: int | None
    options: list[RescueOption]


class JobStatus(Contract):
    id: Key
    status: Literal["queued", "running", "complete", "partial", "cancelled", "failed"]
    input_hash: str
    processed: int = 0
    total_planned: int
    elapsed_ms: int = 0
    result_id: Key | None = None
    error: str | None = None
    cache_hit: bool = False
    candidate_plans: int | None = None
    static_rejections: int | None = None
    screening_futures: int | None = None


class DecisionRequest(Contract):
    result_id: Key
    plan_id: Key
    owner_role: str = Field(min_length=3, max_length=100)
    review_date: date
    rationale: str = Field(default="", max_length=600)
    # The limits the leader is drafting under. A revised budget or staffing rule is checked here as well
    # as in the browser, so an out-of-date plan cannot become a decision by calling the API directly.
    constraints: Constraints | None = None


class Decision(Contract):
    id: Key
    state: Literal["draft", "approved"]
    request: DecisionRequest
    plan: PlanResult
    baseline: Outcome
    target: Goal
    assumptions: list[str]
    evidence: list[Evidence]
    model_version: Key
    dataset_version: Key
    actions: list[str]
    contingency: str
    created_at: datetime
    approved_at: datetime | None = None
    followup: Literal["Awaiting follow-up data"] = "Awaiting follow-up data"
