from collections import Counter
from datetime import date, datetime, timedelta, timezone
from statistics import mean, median
from uuid import uuid4

from .data.repository import Referral, Repository
from .schemas import Chart, Evidence, Finding, MetricCard, Overview, Period, Scope, Series


MIN_SAMPLE = 10
ANCHORS = [
    {"value": "+40%", "label": "Rise in referrals"},
    {"value": "12", "label": "Fragmented departments"},
    {"value": "21 days", "label": "Typical first wait"},
]
REFERRALS = ["referrals"]
EVENTS = ["referrals", "referral_events"]
SLOTS = ["slots", "appointments"]


def prior_period(period: Period) -> Period:
    length = (period.end - period.start).days + 1
    return Period(start=period.start - timedelta(days=length), end=period.start - timedelta(days=1))


def week_scope(end: date, weeks: int = 8) -> Scope:
    return Scope(period=Period(start=end - timedelta(days=weeks * 7 - 1), end=end))


def quantile(values: list[int | float], q: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    index = (len(ordered) - 1) * q
    low = int(index)
    return round(ordered[low] + (ordered[min(low + 1, len(ordered) - 1)] - ordered[low]) * (index - low), 1)


def numeric(value: int | float | None) -> str:
    if value is None:
        return "unavailable"
    return f"{value:,.0f}" if value % 1 == 0 else f"{value:,.1f}"


def validate_scope(repository: Repository, scope: Scope) -> None:
    if not repository.dataset.history_start <= scope.period.start <= scope.period.end <= repository.dataset.as_of:
        raise ValueError("Choose dates within the published synthetic history.")
    repository.selected_departments(scope)


class Analytics:
    def __init__(self, repository: Repository, scope: Scope):
        validate_scope(repository, scope)
        self.repository = repository
        self.scope = scope
        self.period = scope.period
        self.referrals = repository.referrals(scope)
        self.selected = repository.selected_departments(scope)
        self.intake = [ref for ref in self.referrals if ref.requested >= self.period.start]
        self.visits = [ref for ref in self.referrals if self.in_period(ref.attended)]
        self.pending = [ref for ref in self.referrals if ref.pending(self.period.end)]
        self.evidence: list[Evidence] = []
        self.slots = repository.slots(self.period.start, self.period.end)

    def in_period(self, timestamp: date | None) -> bool:
        return timestamp is not None and self.period.start <= timestamp <= self.period.end

    def proof(self, metric: str, title: str, value, unit: str, tables: list[str], n: int | None,
              definition: str, formula: str, *, missing: int | None = 0, limitations=(),
              suppress: bool = False, kind="synthetic_observed") -> Evidence:
        receipt = Evidence(
            id=f"ev-{uuid4().hex}", metric_id=metric, title=title, value=None if suppress else value,
            unit=unit, source_tables=tables, scope=self.scope, sample_n=None if suppress else n,
            missing_n=None if suppress else missing, definition=definition, formula=formula,
            query_id=f"analytics.{metric}.v1", dataset_version=self.repository.dataset.version,
            generated_at=datetime.now(timezone.utc), data_kind=kind,
            limitations=[*limitations, *([f"Cell suppressed below {MIN_SAMPLE} records."] if suppress else [])],
        )
        self.evidence.append(receipt)
        return receipt

    def wait_values(self, items: list[Referral]) -> list[int]:
        return [(ref.attended - ref.requested).days for ref in items if ref.attended and ref.attended >= ref.requested]

    def wait(self):
        values = self.wait_values(self.visits)
        rollup = {
            "median_days": quantile(values, 0.5), "mean_days": round(mean(values), 1) if values else None,
            "p90_days": quantile(values, 0.9), "over_21": sum(value > 21 for value in values),
        }
        evidence = self.proof(
            "first_wait", "First-appointment wait", rollup if values else None, "calendar days",
            EVENTS, len(values), "Wait from original referral to first attended visit during the reporting period.",
            "Compute attended_first − requested. Summarize with linear median and P90 and count waits over 21 days.",
            missing=len(self.visits) - len(values), suppress=0 < len(values) < MIN_SAMPLE,
            limitations=("The denominator is completed first appointments. Pending ages are tracked separately.",),
        )
        buckets = [("0–7", 0, 7), ("8–14", 8, 14), ("15–21", 15, 21), ("22–28", 22, 28), ("29+", 29, float("inf"))]
        counts = [sum(low <= value <= high for value in values) for _, low, high in buckets]
        group_suppressed = any(0 < count < MIN_SAMPLE for count in counts)
        chart_evidence = self.proof(
            "wait_distribution", "Wait distribution", dict(zip((label for label, *_ in buckets), counts)),
            "first appointments", EVENTS, len(values), "Distribution of completed first waits by calendar days.",
            "Count waits in disjoint calendar-day bands.", suppress=group_suppressed or 0 < len(values) < MIN_SAMPLE,
        )
        chart = self.chart(
            "wait-distribution", "histogram", "First-appointment wait distribution",
            [Series(key="count", label="First appointments", unit="visits")],
            [{"label": label, "count": count if chart_evidence.value is not None else None}
             for (label, *_), count in zip(buckets, counts)], chart_evidence,
            notes=["Calendar-day bands. Pending referrals are reported separately."],
        )
        return evidence, chart

    def backlog(self) -> Evidence:
        day_before = self.period.start - timedelta(days=1)
        start = sum(ref.pending(day_before) for ref in self.referrals)
        closures = sum(self.in_period(ref.closed) for ref in self.referrals)
        ages = [(self.period.end - ref.requested).days for ref in self.pending]
        count = len(ages)
        suppressed = any(0 < number < MIN_SAMPLE for number in (start, count, len(self.intake), len(self.visits)))
        return self.proof(
            "backlog", "Active backlog",
            {"end": count, "start": start, "new_referrals": len(self.intake), "attended": len(self.visits),
             "withdrawals": closures if closures == 0 or closures >= MIN_SAMPLE else None,
             "pending_over_21": sum(age > 21 for age in ages), "pending_p90_days": quantile(ages, 0.9),
             "pending_median_days": quantile(ages, 0.5),
             "pending_mean_days": round(mean(ages), 1) if ages else None},
            "referrals", EVENTS, count, "Referrals awaiting a first appointment at the end of the period.",
            "opening backlog + new referrals − first appointments − valid withdrawals",
            suppress=suppressed, limitations=("Pending age starts at the original request date.",),
        )

    def volume(self) -> Evidence:
        previous = prior_period(self.period)
        current = len(self.intake)
        has_history = previous.start >= self.repository.dataset.history_start
        before = sum(previous.start <= ref.requested <= previous.end for ref in self.referrals) if has_history else None
        show_comparison = before is not None and (before == 0 or before >= MIN_SAMPLE)
        growth = round((current - before) / before * 100, 1) if before and show_comparison else None
        return self.proof(
            "referrals", "Intake and comparable growth",
            {"current": current, "previous": before if show_comparison else None, "growth_pct": growth,
             "previous_period": previous.model_dump(mode="json") if has_history else None},
            "referrals", REFERRALS, current, "Unique eligible referral records created in each window.",
            "(current − previous) ÷ previous × 100 using the immediately preceding window of the same length.",
            suppress=0 < current < MIN_SAMPLE,
            limitations=(() if before else ("Growth is undefined without a positive comparable prior count.",)),
        )

    def throughput(self) -> Evidence:
        n = len(self.visits)
        return self.proof(
            "throughput", "First appointments attended", n, "visits", EVENTS, n,
            "Distinct referrals with an attended first visit during the period.",
            "Count one first-attended event per eligible referral.", suppress=0 < n < MIN_SAMPLE,
        )

    def capacity(self) -> Evidence:
        counts = Counter(slot.outcome or "unallocated" for slot in self.slots)
        scheduled = len(self.slots)
        available_minutes = sum(slot.minutes for slot in self.slots)
        occupied_minutes = sum(slot.minutes for slot in self.slots if slot.outcome == "attended")
        unused = scheduled - counts["attended"]
        scheduled_appointments = scheduled - counts["unallocated"]
        return self.proof(
            "capacity", "Shared routine appointment capacity",
            {"scheduled": scheduled, "attended": counts["attended"], "unused": unused,
             "recoverable": sum(slot.recoverable for slot in self.slots),
             "no_show": counts["no_show"], "advance_cancel": counts["advance_cancel"],
             "late_cancel": counts["late_cancel"], "unallocated": counts["unallocated"],
             "available_minutes": available_minutes, "occupied_minutes": occupied_minutes,
             "utilization_pct": round(100 * occupied_minutes / available_minutes, 1) if available_minutes else None,
             "no_show_rate": round(100 * counts["no_show"] / scheduled_appointments, 1) if scheduled_appointments else None}
            if scheduled else None,
            "slots", SLOTS, scheduled, "Routine first-appointment schedule across the shared university pool.",
            "Unused equals planned minus attended. Potentially recoverable counts advance cancellations known before the service date.",
            limitations=("Capacity is university-wide for this shared pool. Recovery depends on lead time and availability.",),
        )

    def quality(self) -> Evidence:
        ready = [ref for ref in self.intake if ref.ready]
        missing = sum(ref.processing is None for ref in ready)
        return self.proof(
            "quality", "Processing record coverage", {"ready": len(ready), "missing_processing": missing},
            "referrals", EVENTS, len(ready), "Intake records with an observed ready event and no processing timestamp.",
            "Count ready referrals created in the period whose earliest processing event is missing.",
            missing=missing, suppress=0 < len(ready) < MIN_SAMPLE,
            limitations=("Coverage describes synthetic source records. Referrals still in intake are outside this check.",),
        )

    def stage_delay(self) -> Evidence:
        ready = [ref for ref in self.intake if ref.ready]
        complete = [ref for ref in ready if ref.processing and ref.requested <= ref.processing <= ref.ready]
        return self.proof(
            "stage_delay", "Intake stage timing",
            {"request_to_processing": median((ref.processing - ref.requested).days for ref in complete),
             "processing_to_ready": median((ref.ready - ref.processing).days for ref in complete)} if complete else None,
            "calendar days", EVENTS, len(complete), "Median time between intake stages for completed transitions.",
            "Median date differences among intake records with ordered request, processing and ready events.",
            missing=len(ready) - len(complete), suppress=0 < len(complete) < MIN_SAMPLE,
        )

    def department_chart(self) -> tuple[Evidence, Chart]:
        grouped: dict[str, list[Referral]] = {dep: [] for dep in self.selected}
        for referral in self.visits:
            grouped[referral.department].append(referral)
        rows = []
        for department in self.repository.departments:
            if department.id not in grouped:
                continue
            values = self.wait_values(grouped[department.id])
            measurable = len(values) >= MIN_SAMPLE
            rows.append({
                "label": department.name, "median": quantile(values, 0.5) if measurable else None,
                "p90": quantile(values, 0.9) if measurable else None,
                "visits": len(values) if measurable else None,
            })
        rows.sort(key=lambda row: (-float(row["median"] or 0), str(row["label"])))
        evidence = self.proof(
            "department_wait", "Wait by source department", rows, "calendar days", EVENTS,
            len(self.visits) if all(row["median"] is not None for row in rows) else None,
            "Completed first-appointment wait summarized across source departments in the routine pool.",
            "Group by original source department and report median and P90 for groups with at least 10 waits.",
            limitations=("Small and empty cohorts are shown as unavailable.",),
        )
        return evidence, self.chart(
            "department-waits", "bar", "First wait by source department",
            [Series(key="median", label="Median wait", unit="days"), Series(key="p90", label="P90 wait", unit="days"),
             Series(key="visits", label="Sample count", unit="visits")],
            rows, evidence, notes=["P90 is the wait at or below which 90% of completed visits fall. Minimum 10 visits per department."],
        )

    def trend(self) -> tuple[Evidence, Chart]:
        rows = []
        start = self.period.start
        while start <= self.period.end:
            end = min(start + timedelta(days=6), self.period.end)
            entered = sum(start <= ref.requested <= end for ref in self.intake)
            served = sum(start <= ref.attended <= end for ref in self.visits)
            rows.append({
                "label": start.strftime("%d %b").lstrip("0"), "from": start.isoformat(), "to": end.isoformat(),
                "referrals": None if 0 < entered < MIN_SAMPLE else entered,
                "attended": None if 0 < served < MIN_SAMPLE else served,
            })
            start = end + timedelta(days=1)
        evidence = self.proof(
            "weekly_activity", "Weekly referral and first-appointment counts", rows, "referrals / visits", EVENTS,
            len(self.intake) if all(row["referrals"] is not None for row in rows) else None,
            "Counts of inbound referrals and first appointments in consecutive seven-day bins.",
            "Count distinct referral IDs by request date and first-attended date independently.",
            limitations=("Inbound referrals and attended visits can describe different intake cohorts. Small cells are suppressed.",),
        )
        return evidence, self.chart(
            "weekly-activity", "line", "Demand vs. first appointments",
            [Series(key="referrals", label="New referrals", unit="referrals"),
             Series(key="attended", label="First appointments", unit="visits")], rows, evidence,
            notes=["Counts per seven-day reporting period. Dates mark the start of each period."],
        )

    def funnel(self) -> tuple[Evidence, Chart]:
        rows = [
            {"label": "Received", "count": len(self.intake)},
            {"label": "Ready for booking", "count": sum(bool(ref.ready) for ref in self.intake)},
            {"label": "Booked at least once", "count": sum(bool(ref.booked) for ref in self.intake)},
            {"label": "Attended first visit", "count": sum(bool(ref.attended) for ref in self.intake)},
        ]
        missing = any(0 < row["count"] < MIN_SAMPLE for row in rows)
        evidence = self.proof(
            "intake_funnel", "Intake cohort progression",
            {"stages": rows, "pending": sum(ref.pending(self.period.end) for ref in self.intake),
             "withdrawn": sum(self.in_period(ref.closed) for ref in self.intake)},
            "referrals", EVENTS, len(self.intake), "One intake cohort followed up through the end of the period.",
            "Count referrals created in the window that reached each stage by its end.",
            suppress=missing, limitations=("Recent arrivals have had less time to receive their first appointment.",),
        )
        return evidence, self.chart(
            "cohort-funnel", "funnel", "Progress through support stages",
            [Series(key="count", label="Referrals", unit="referrals")],
            [{**row, "count": None} for row in rows] if missing else rows, evidence,
            notes=["All bars use the same intake cohort."],
        )

    def chart(self, id: str, kind, title: str, series: list[Series], rows: list[dict], evidence: Evidence,
              *, period: Period | None = None, notes=()) -> Chart:
        return Chart(id=id, type=kind, title=title, series=series, rows=rows, evidence_ids=[evidence.id],
                     period=period or self.period, data_kind=evidence.data_kind, notes=list(notes))

    def overview(self) -> Overview:
        wait, _ = self.wait()
        backlog = self.backlog()
        volume = self.volume()
        throughput = self.throughput()
        _, trend = self.trend()
        _, departments = self.department_chart()
        growth_pct = (volume.value or {}).get("growth_pct")
        pending_over = (backlog.value or {}).get("pending_over_21")
        return Overview(
            dataset=self.repository.dataset, scope=self.scope, scenario_anchors=ANCHORS,
            metrics=[
                MetricCard(id="wait", label="Median first wait", value=(wait.value or {}).get("median_days"),
                           unit="days", detail=f"P90 {numeric(wait.value['p90_days'])} days" if wait.value else "Completed first visits",
                           evidence_ids=[wait.id]),
                MetricCard(id="backlog", label="Active backlog", value=(backlog.value or {}).get("end"),
                           unit="referrals", detail=f"{numeric(pending_over)} pending over 21 days" if pending_over is not None else "At period end",
                           evidence_ids=[backlog.id]),
                MetricCard(id="referrals", label="New referrals", value=(volume.value or {}).get("current"),
                           unit="referrals", detail=f"{growth_pct:+.0f}% vs. prior period" if growth_pct is not None else "Unique referrals in period",
                           evidence_ids=[volume.id]),
                MetricCard(id="attended", label="First appointments", value=throughput.value,
                           unit="visits", detail="First visits attended in period", evidence_ids=[throughput.id]),
            ],
            charts=[trend, departments], evidence=self.evidence,
        )


def finding(receipt: Evidence, description: str, *, projection: bool = False) -> Finding:
    return Finding(text=description, evidence_ids=[receipt.id], type="projected" if projection else "observed")
