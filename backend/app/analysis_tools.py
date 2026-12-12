from datetime import timedelta
from typing import Annotated, Literal

from pydantic import Field, model_validator

from .analyst import Report, analyze, forecast
from .analytics import Analytics, MIN_SAMPLE, finding, numeric, prior_period, validate_scope, week_scope
from .data.repository import Repository
from .schemas import (
    Constraints, Context, Contract, DecisionObjective, Finding, Goal, Key, Keys, Operation, Period, Scenario, Scope, Series,
)


Metric = Literal["referrals", "first_wait", "backlog", "throughput", "capacity", "cancellations", "stage_delay", "funnel", "quality"]
ChartKind = Literal["auto", "none", "bar", "line", "histogram", "funnel", "table"]
MetricList = Annotated[list[Metric], Field(min_length=1, max_length=4)]
SharedMetric = {"capacity", "cancellations"}
METRICS = {
    "referrals": ("New referrals", "referrals", "current", "volume"),
    "first_wait": ("Median first wait", "days", "median_days", "wait"),
    "backlog": ("Pending referrals", "referrals", "end", "backlog"),
    "throughput": ("First appointments", "visits", None, "throughput"),
    "capacity": ("Available routine slots", "slots", "scheduled", "capacity"),
    "cancellations": ("Slots lost to cancellation", "slots", "cancellations", "capacity"),
    "stage_delay": ("Median processing-to-ready time", "days", "processing_to_ready", "stage_delay"),
    "funnel": ("Intake cohort", "referrals", None, "funnel"),
    "quality": ("Missing processing timestamps", "referrals", "missing_processing", "quality"),
}
NEXT_STEPS = {
    "referrals": "Compare the trend with attended first appointments to see whether throughput kept pace.",
    "first_wait": "Review pending ages alongside completed waits before setting an access target.",
    "backlog": "Check the oldest pending referrals and compare upcoming routine slot supply with expected demand.",
    "throughput": "Compare completed visits with offered slots and reasons a booked slot went unused.",
    "capacity": "Review slot losses and test whether backfilling advance cancellations would improve access.",
    "cancellations": "Audit advance cancellations for timing and an eligible callback list before estimating recoverable capacity.",
    "stage_delay": "Review intake handoffs and verify timestamps for cases with a missing processing event.",
    "funnel": "Check the largest stage drop with a matched follow-up window before interpreting progression.",
    "quality": "Request complete processing timestamps before drawing stronger conclusions about intake delays.",
}
FOLLOWUPS = {
    "referrals": "How has referral volume changed week by week?",
    "first_wait": "Which departments have the highest P90 wait and oldest pending referrals?",
    "backlog": "How many referrals are pending beyond 21 days?",
    "throughput": "How many first-appointment slots went unused?",
    "capacity": "How many slots were lost to cancellations or no-shows?",
    "cancellations": "Can we improve first waits without hiring?",
    "stage_delay": "Which departments have the slowest intake processing?",
    "funnel": "Where are processing records missing?",
    "quality": "Compare intake stages between departments.",
}


class Slice(Contract):
    period: Period | None = None
    recent_weeks: int | None = Field(default=None, ge=1, le=24)
    departments: Keys | None = None
    exclude: Keys | None = None

    @model_validator(mode="after")
    def single_window(self):
        if self.period is not None and self.recent_weeks is not None:
            raise ValueError("Choose one date window.")
        return self

    def resolve(self, repo: Repository, current: Scope) -> Scope:
        period = self.period or (week_scope(repo.dataset.as_of, self.recent_weeks).period
                                 if self.recent_weeks else current.period)
        bound = Scope(
            period=period,
            department_ids=current.department_ids if self.departments is None else self.departments,
            excluded_department_ids=sorted(set(current.excluded_department_ids) | set(self.exclude or [])),
        )
        validate_scope(repo, bound)
        return bound


class Measure(Contract):
    metric: Metric
    group_by: Literal["overall", "department", "week"] = "overall"
    order_by: Literal["primary", "p90", "overdue", "sample"] = "primary"
    descending: bool = True
    chart: ChartKind = "auto"
    filters: Slice | None = None

    @model_validator(mode="after")
    def compatible(self):
        if self.group_by == "department" and self.metric in SharedMetric | {"funnel", "quality"}:
            raise ValueError("This measure uses the shared pool or a whole reporting cohort.")
        if self.group_by == "week" and self.metric in {"funnel", "quality"}:
            raise ValueError("Choose an overall view for this measure.")
        if self.order_by in {"p90", "overdue"} and (
            self.metric not in {"first_wait", "backlog"} or self.group_by != "department"
        ):
            raise ValueError("P90 and overdue sorting require a department wait or backlog comparison.")
        if self.chart == "histogram" and (self.metric != "first_wait" or self.group_by != "overall"):
            raise ValueError("A histogram requires an overall first-wait distribution.")
        if self.chart == "funnel" and self.metric != "funnel":
            raise ValueError("A funnel requires the intake-cohort measure.")
        if self.chart == "line" and (self.group_by != "week" and self.metric != "referrals"):
            raise ValueError("Use a line only for a chronological series.")
        if self.chart == "line" and self.group_by == "department":
            raise ValueError("Use a bar or table to compare departments.")
        return self


class ComparePeriods(Contract):
    metrics: MetricList
    previous: Period | None = None
    filters: Slice | None = None
    chart: Literal["bar", "table", "none"] = "bar"


class ForecastDemand(Contract):
    horizon_weeks: int = Field(default=4, ge=1, le=12)
    filters: Slice | None = None


class InspectComparison(Contract):
    plan_id: Key | None = None


class RefineContext(Contract):
    filters: Slice | None = None
    target: Goal | None = None
    constraints: Constraints | None = None
    scenario: Scenario | None = None
    objective: DecisionObjective | None = None


class FinishInvestigation(Contract):
    intent: Operation
    summary_ids: list[Key] = Field(max_length=3)
    finding_ids: list[Key] = Field(max_length=10)
    chart_ids: list[Key] = Field(max_length=6)
    next_step_ids: list[Key] = Field(max_length=4)
    followup_ids: list[Key] = Field(max_length=4)
    clarification: Literal["scope", "metric", "target", "unsupported"] | None = None


def receipt_for(analysis: Analytics, metric: Metric):
    method = METRICS[metric][3]
    result = getattr(analysis, method)()
    return result[0] if isinstance(result, tuple) else result


def scalar(receipt, metric: Metric, key: str | None):
    if receipt.value is None:
        return None
    if metric == "cancellations":
        return receipt.value["advance_cancel"] + receipt.value["late_cancel"]
    return receipt.value.get(key) if key is not None else receipt.value


def period_comparison(repository: Repository, scope: Scope, args: ComparePeriods) -> tuple[Report, list]:
    previous = args.previous or prior_period(scope.period)
    if previous.start < repository.dataset.history_start:
        return Report("The earlier comparison period is outside the published history."), []
    if previous.end >= scope.period.start or (previous.end - previous.start) != (scope.period.end - scope.period.start):
        raise ValueError("Use an earlier, non-overlapping period of the same length.")
    result = Report("Compare equal-length periods using the same measure and reporting population.")
    evidence = []
    for metric in dict.fromkeys(args.metrics):
        if metric == "funnel":
            raise ValueError("Compare referral volumes or completed appointments across periods.")
        label, unit, key, _ = METRICS[metric]
        primary = scope if metric not in SharedMetric else Scope(period=scope.period)
        old = primary.model_copy(update={"period": previous})
        now_a, old_a = Analytics(repository, primary), Analytics(repository, old)
        current_receipt, previous_receipt = receipt_for(now_a, metric), receipt_for(old_a, metric)
        current, earlier = scalar(current_receipt, metric, key), scalar(previous_receipt, metric, key)
        rows = [
            {"label": "Previous", "value": earlier, "from": previous.start.isoformat(), "to": previous.end.isoformat()},
            {"label": "Selected", "value": current, "from": scope.period.start.isoformat(), "to": scope.period.end.isoformat()},
        ]
        comparison = now_a.proof(
            f"compare_{metric}", f"{label} across comparable periods", rows, unit, current_receipt.source_tables,
            current_receipt.sample_n, "The same measure calculated over each equal-length window.",
            f"{current_receipt.query_id} on each window with identical department filters.",
            missing=current_receipt.missing_n,
            limitations=("A difference across periods describes a change. Its cause requires separate evidence.",),
        )
        evidence.extend([current_receipt, previous_receipt, comparison])
        if current is not None and earlier is not None:
            delta = current - earlier
            result.findings.append(finding(
                comparison, f"{label} was {numeric(current)} {unit} in the selected period and {numeric(earlier)} "
                f"{unit} previously. The difference was {delta:+.1f} {unit}."
            ))
        else:
            result.limitations.append(f"{label} is unavailable for at least one period.")
        if args.chart != "none":
            result.charts.append(now_a.chart(
                f"compare-{metric}", args.chart, comparison.title, [Series(key="value", label=label, unit=unit)],
                rows, comparison, period=Period(start=previous.start, end=scope.period.end),
            ))
    return result, evidence


def department_measure(analysis: Analytics, args: Measure) -> Report:
    metric = args.metric
    label, unit, key, _ = METRICS[metric]
    rows = []
    receipts = []
    for dep in analysis.repository.departments:
        if dep.id not in analysis.selected:
            continue
        scoped = Scope(period=analysis.period, department_ids=[dep.id])
        cohort = Analytics(analysis.repository, scoped)
        receipt = receipt_for(cohort, metric)
        receipts.append(receipt)
        value = scalar(receipt, metric, key)
        row = {"label": dep.name, "value": value, "n": receipt.sample_n}
        if metric in {"first_wait", "backlog"}:
            pending = [(analysis.period.end - item.requested).days for item in cohort.pending]
            row["overdue"] = sum(age > 21 for age in pending) if len(pending) >= MIN_SAMPLE or not pending else None
            row["p90"] = (receipt.value or {}).get("p90_days" if metric == "first_wait" else "pending_p90_days")
        rows.append(row)

    column = {"primary": "value", "p90": "p90", "overdue": "overdue", "sample": "n"}[args.order_by]
    row_order = [column, *(key for key in ("p90", "overdue", "value", "n") if key != column)]

    def sort_key(row):
        sign = -1 if args.descending else 1
        return tuple(sign * row[key] if row.get(key) is not None else float("inf") for key in row_order) + (row["label"],)

    rows.sort(key=sort_key)
    receipt = analysis.proof(
        f"grouped_{metric}", f"{label} by source department", rows, unit,
        sorted({table for item in receipts for table in item.source_tables}), None,
        "The selected measure summarized by the referral's original source department.",
        "Compute the measure per department. Rank by the chosen field and use P90, overdue count and sample as secondary measures.",
        missing=None, limitations=("Departments refer into a shared routine counselling pool. Department comparisons describe access, "
                                   "and do not assign capacity or establish causality.",),
    )
    types = [Series(key="value", label=label, unit=unit)]
    if metric in {"first_wait", "backlog"}:
        types.extend([Series(key="p90", label="P90 first wait" if metric == "first_wait" else "P90 pending age", unit="days"),
                      Series(key="overdue", label="Pending over 21 days", unit="referrals")])
    types.append(Series(key="n", label="Sample", unit="records"))
    graph_kind = "table" if metric == "backlog" else "bar"
    chart = analysis.chart("department-" + metric.replace("_", "-"), graph_kind, receipt.title, types, rows, receipt)
    chart.orientation = "horizontal"
    report = Report("Compare the source cohorts using the requested measure and sample sizes.",
                    charts=[chart], limitations=list(receipt.limitations))
    measured = [row for row in rows if row.get(column) is not None and row["n"]]
    if not measured:
        report.summary = "This scope has too few measurable department records for the requested comparison."
        return report
    if metric == "first_wait":
        medians = [row for row in rows if row["value"] is not None and row["n"]]
        if medians:
            highest = max(row["value"] for row in medians)
            tied = [row for row in rows if row["value"] == highest and row["n"]]
            if len(tied) > 1:
                names = ", ".join(row["label"] for row in tied)
                report.findings.append(finding(receipt, f"{names} share the highest median of {numeric(highest)} days. "
                                               "Their P90 waits, overdue queues and sample sizes show different parts of the access picture."))
    heading = {"p90": "P90 wait", "overdue": "Pending over 21 days", "n": "Sample size"}.get(column, label)
    for row in measured[:4]:
        parts = [f"{heading.lower()} {numeric(row[column])}"]
        if metric in {"first_wait", "backlog"}:
            parts = [
                f"{label.lower()} {numeric(row['value'])} {unit}",
                f"P90 {numeric(row['p90'])} days" if row["p90"] is not None else "P90 unavailable",
                f"{numeric(row['overdue'])} pending over 21 days" if row["overdue"] is not None else "overdue count unavailable",
            ]
        parts.append(f"{numeric(row['n'])} records in the primary measure")
        report.findings.append(finding(receipt, f"{row['label']} has " + ", ".join(parts) + "."))
    return report


def weekly_measure(analysis: Analytics, args: Measure, context: Context) -> Report:
    if args.metric == "referrals":
        report = analyze("referrals", analysis, context, "")
        weekly = next(item for item in analysis.evidence if item.metric_id == "weekly_activity")
        rows = weekly.value
        # Only identify a run in complete weeks with publishable counts on both sides.
        full_weeks = ((analysis.period.end - analysis.period.start).days + 1) // 7
        above = [r["referrals"] is not None and r["attended"] is not None and r["referrals"] > r["attended"]
                 for r in rows[:full_weeks]]
        start = next((i for i in range(full_weeks - 2) if all(above[i:i + 3])), None)
        if start is not None:
            report.findings.append(finding(weekly, f"The first run of three weeks with more referrals than visits "
                                           f"in this window began {rows[start]['from']}. It may have begun earlier."))
        return report
    label, unit, key, _ = METRICS[args.metric]
    start = analysis.period.start
    rows = []
    tables = set()
    while start <= analysis.period.end:
        end = min(analysis.period.end, start + timedelta(days=6))
        scope = analysis.scope.model_copy(update={"period": Period(start=start, end=end)})
        item = receipt_for(Analytics(analysis.repository, scope), args.metric)
        rows.append({
            "label": start.strftime("%d %b").lstrip("0"), "value": scalar(item, args.metric, key),
            "from": start.isoformat(), "to": end.isoformat(), "n": item.sample_n,
        })
        tables.update(item.source_tables)
        start = end + timedelta(days=1)
    receipt = analysis.proof(
        f"weekly_{args.metric}", f"{label} by reporting week", rows, unit, sorted(tables), None,
        "One calculation for each consecutive seven-day bin within the reporting window.",
        "Apply the same measure with the same filters to each weekly bin.", missing=None,
    )
    report = Report("Use the weekly series to identify changes worth investigating.", charts=[
        analysis.chart("weekly-" + args.metric.replace("_", "-"), "line", receipt.title, [
            Series(key="value", label=label, unit=unit), Series(key="n", label="Sample", unit="records")
        ], rows, receipt)
    ])
    measured = [row for row in rows if row["value"] is not None]
    if measured:
        first, last = measured[0], measured[-1]
        report.findings.append(finding(
            receipt, f"{label} was {numeric(first['value'])} {unit} in the first measurable period "
            f"and {numeric(last['value'])} {unit} in the last."
        ))
    return report


def overall_measure(analysis: Analytics, args: Measure, context: Context) -> Report:
    mapped = {"referrals": "referrals", "first_wait": "waits", "capacity": "capacity", "funnel": "funnel", "quality": "quality"}
    if args.metric in mapped:
        return analyze(mapped[args.metric], analysis, context, "")
    receipt = receipt_for(analysis, args.metric)
    if receipt.value is None:
        return Report("The selected window has insufficient records for this measure.", limitations=receipt.limitations)
    value = receipt.value
    if args.metric == "backlog":
        text = (f"{numeric(value['end'])} referrals were open at period end. {numeric(value['pending_over_21'])} "
                f"were older than 21 days. P90 pending age was {numeric(value['pending_p90_days'])} days."
                if value["end"] else "Zero referrals were open at the end of the window.")
    elif args.metric == "stage_delay":
        text = (f"Request to processing took a median {numeric(value['request_to_processing'])} days. "
                f"Processing to ready took a median {numeric(value['processing_to_ready'])} days among timestamp-complete referrals.")
    elif args.metric == "cancellations":
        text = (f"The shared pool recorded {numeric(value['advance_cancel'])} advance and "
                f"{numeric(value['late_cancel'])} late cancellations, plus {numeric(value['no_show'])} no-shows. "
                f"Utilization was {numeric(value['utilization_pct'])}%.")
    else:
        text = f"{numeric(value)} referrals reached an attended first appointment during the period."
    report = Report(receipt.definition, [finding(receipt, text)], limitations=receipt.limitations)
    if args.metric == "cancellations":
        rows = [{"label": label, "count": value[key]} for key, label in (
            ("advance_cancel", "Advance cancellation"), ("late_cancel", "Late cancellation"), ("no_show", "No-show")
        )]
        report.charts.append(analysis.chart("slot-losses", "bar", "Shared routine slot losses",
                                           [Series(key="count", label="Slots", unit="slots")], rows, receipt))
    return report


def measure(repository: Repository, context: Context, args: Measure) -> tuple[Report, list]:
    scope = args.filters.resolve(repository, context.scope) if args.filters else context.scope
    analysis = Analytics(repository, Scope(period=scope.period) if args.metric in SharedMetric else scope)
    if args.group_by == "department":
        report = department_measure(analysis, args)
    elif args.group_by == "week":
        report = weekly_measure(analysis, args, context)
    else:
        report = overall_measure(analysis, args, context)
    if args.chart == "none":
        report.charts = []
    elif args.chart != "auto":
        for chart in report.charts:
            chart.type = args.chart
    if report.findings:
        report.next_steps.append(Finding(text=NEXT_STEPS[args.metric], evidence_ids=report.findings[0].evidence_ids))
    report.followups.append(FOLLOWUPS[args.metric])
    return report, analysis.evidence


def demand_forecast(repository: Repository, context: Context, args: ForecastDemand):
    scope = args.filters.resolve(repository, context.scope) if args.filters else context.scope
    analysis = Analytics(repository, scope)
    return forecast(analysis, args.horizon_weeks), analysis.evidence
