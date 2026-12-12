from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


Key = Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")]
Keys = Annotated[list[Key], Field(max_length=12)]
Operation = Literal["investigate", "departments", "referrals", "waits", "backlog",
                    "capacity", "funnel", "quality", "forecast", "decision", "unsupported"]
GoalMetric = Literal["median_first_wait_days", "backlog_end", "p90_wait_days", "overdue_rate"]
DecisionObjective = Literal["robust", "minimum_cost", "best_outcome", "least_added_capacity"]
ScenarioName = Literal["normal", "high_demand", "exams", "staff_shortage", "combined", "custom"]


class Period(Contract):
    start: date
    end: date

    @model_validator(mode="after")
    def ordered(self):
        if self.end < self.start:
            raise ValueError("The end date must follow the start date.")
        return self


class Scope(Contract):
    period: Period
    department_ids: Keys = Field(default_factory=list)
    excluded_department_ids: Keys = Field(default_factory=list)


class Goal(Contract):
    metric: GoalMetric
    value: float = Field(ge=0, le=50_000)
    horizon_weeks: int = Field(ge=1, le=12, default=8)

    @model_validator(mode="after")
    def valid_unit_range(self):
        if self.metric == "overdue_rate" and self.value > 100:
            raise ValueError("Overdue rate uses a percentage from 0 to 100.")
        if self.metric == "backlog_end" and not self.value.is_integer():
            raise ValueError("The backlog target uses a whole number of referrals.")
        return self


class Constraints(Contract):
    budget_inr: int | None = Field(default=None, ge=0, le=10_000_000)
    hiring_policy: Literal["no_permanent", "none", "any"] | None = None
    max_lead_weeks: int | None = Field(default=None, ge=0, le=12)
    max_overtime_hours: float | None = Field(default=None, ge=0, le=500)
    max_temporary_staff: int | None = Field(default=None, ge=0, le=20)


class Scenario(Contract):
    name: ScenarioName = "normal"
    demand_increase_pct: float = Field(default=0, ge=0, le=100)
    staff_unavailable: int = Field(default=0, ge=0, le=5)

    @model_validator(mode="after")
    def explicit_custom_inputs(self):
        if self.name != "custom" and (self.demand_increase_pct or self.staff_unavailable):
            raise ValueError("Use the custom scenario for explicit demand and staff values.")
        return self


class Context(Contract):
    scope: Scope
    baseline_version: Key
    target: Goal | None = None
    constraints: Constraints = Field(default_factory=Constraints)
    scenario: Scenario = Field(default_factory=Scenario)
    objective: DecisionObjective = "robust"


class ContextPatch(Contract):
    scope: Scope | None = None
    target: Goal | None = None
    constraints: Constraints | None = None
    scenario: Scenario | None = None
    objective: DecisionObjective | None = None


class Evidence(Contract):
    id: Key
    metric_id: Key
    title: str
    value: JsonValue
    unit: str
    source_tables: list[str]
    scope: Scope
    sample_n: int | None
    missing_n: int | None
    definition: str
    formula: str
    query_id: str
    dataset_version: Key
    generated_at: datetime
    data_kind: Literal["synthetic_observed", "projection", "simulation"]
    limitations: list[str] = Field(default_factory=list)


class Finding(Contract):
    text: str
    type: Literal["observed", "hypothesis", "projected"] = "observed"
    evidence_ids: list[Key] = Field(default_factory=list)


class Series(Contract):
    key: Key
    label: str
    unit: str


class Chart(Contract):
    id: Key
    type: Literal["line", "bar", "funnel", "histogram", "table"]
    title: str
    x_key: Key = "label"
    series: list[Series]
    rows: list[dict[str, str | int | float | None]]
    evidence_ids: list[Key]
    period: Period
    data_kind: Literal["synthetic_observed", "projection", "simulation"] = "synthetic_observed"
    notes: list[str] = Field(default_factory=list)
    orientation: Literal["horizontal", "vertical"] | None = None


class ToolStep(Contract):
    tool: Key
    status: Literal["complete"] = "complete"
    elapsed_ms: int


class MetricCard(Contract):
    id: Key
    label: str
    value: float | int | None
    unit: str
    detail: str
    evidence_ids: list[Key]


class Dataset(Contract):
    version: Key
    content_hash: str
    seed: int
    history_start: date
    as_of: date


class Department(Contract):
    id: Key
    name: str
    source_system: str
    source_schema: int


class Overview(Contract):
    dataset: Dataset
    scope: Scope
    scenario_anchors: list[dict[str, str]]
    metrics: list[MetricCard]
    charts: list[Chart]
    evidence: list[Evidence]


class ChatRequest(Contract):
    signal_id: Key | None = None
    conversation_id: Key | None = None
    message: str = Field(min_length=1, max_length=600)
    mode: Literal["quick", "deep"] = "quick"
    context_patch: ContextPatch | None = None
    simulation_result_id: Key | None = None
    trace_id: Key | None = None
    offline: bool = False


class ChatAnswer(Contract):
    conversation_id: Key
    message_id: Key
    mode: Literal["quick"] = "quick"
    provider_mode: Literal["demo", "provider", "fallback"]
    status: Literal["ok", "needs_clarification", "insufficient_data"]
    intent: Operation
    context: Context
    summary: str
    summary_evidence_ids: list[Key] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)
    charts: list[Chart] = Field(default_factory=list)
    evidence: list[Evidence] = Field(default_factory=list)
    limitations: list[str] = Field(default_factory=list)
    suggested_followups: list[str] = Field(default_factory=list)
    next_steps: list[Finding] = Field(default_factory=list)
    simulation_offer: bool = False
    preview_result_id: Key | None = None
    referenced_simulation_id: Key | None = None
    tool_trace: list[ToolStep] = Field(default_factory=list)


class Exchange(Contract):
    question: str
    answer: ChatAnswer


class SavedQuery(Contract):
    tool: Key
    arguments: dict[str, JsonValue]


class Conversation(Contract):
    id: Key
    context: Context
    intent: Operation = "investigate"
    exchanges: list[Exchange] = Field(default_factory=list)
    queries: list[SavedQuery] = Field(default_factory=list)
    simulation_result_id: Key | None = None
