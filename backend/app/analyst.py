import re
from dataclasses import dataclass, field
from datetime import timedelta
from statistics import mean

from .analytics import Analytics, finding, numeric
from .schemas import Chart, Context, Finding, Operation, Period, Series


@dataclass
class Report:
    summary: str
    findings: list[Finding] = field(default_factory=list)
    charts: list[Chart] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    next_steps: list[Finding] = field(default_factory=list)
    followups: list[str] = field(default_factory=list)


def format_wait(value) -> str:
    return f"{numeric(value)} days"


def investigation(analytics: Analytics) -> Report:
    waits, _ = analytics.wait()
    _, trend = analytics.trend()
    _, departments = analytics.department_chart()
    volume = analytics.volume()
    served = analytics.throughput()
    capacity = analytics.capacity()
    stages = analytics.stage_delay()
    backlog = analytics.backlog()
    findings = []
    summary = "The records show several points where delays can build. Here is what we can measure in this scope."
    if waits.value:
        summary = "Demand, unused appointments and intake delays give three places to investigate the first-appointment wait."
        findings.append(finding(waits, f"The median first wait was {format_wait(waits.value['median_days'])} and "
                               f"P90 was {format_wait(waits.value['p90_days'])}. "
                               f"{numeric(waits.value['over_21'])} completed first visits took more than 21 days."))
    if volume.value and served.value is not None:
        findings.append(Finding(
            text=f"{numeric(volume.value['current'])} new referrals arrived and {numeric(served.value)} first visits "
                 "were attended during the same period.",
            evidence_ids=[volume.id, served.id],
        ))
    if backlog.value:
        findings.append(finding(backlog, f"{numeric(backlog.value['end'])} referrals were pending at period end. "
                               f"{numeric(backlog.value['pending_over_21'])} had been open for more than 21 days."))
    if capacity.value:
        findings.append(finding(capacity, f"In the university-wide routine pool, {numeric(capacity.value['unused'])} "
                               f"of {numeric(capacity.value['scheduled'])} slots went unused. "
                               f"{numeric(capacity.value['recoverable'])} were cancelled ahead of the slot date."))
    if stages.value:
        findings.append(finding(stages, f"Processing to ready took a median {format_wait(stages.value['processing_to_ready'])} "
                               "among intake records with both timestamps."))
    return Report(summary, findings, [trend, departments],
                  ["These are descriptive patterns. Establishing causes would require further evidence.",
                   "Reported first waits cover attended visits. Pending ages are reported separately."])


def forecast(analytics: Analytics, horizon: int = 4) -> Report:
    observed, _ = analytics.trend()
    counts = [row["referrals"] for row in observed.value]
    days = (analytics.period.end - analytics.period.start).days + 1
    if len(counts) < 8 or days % 7 or any(value is None for value in counts):
        return Report("Choose at least eight complete seven-day periods with unsuppressed referral counts for a demand outlook.")
    if not any(counts):
        return Report("The selected history has zero referrals. Demand forecasting requires observed intake.")
    historic = counts[:-4]
    holdout = counts[-4:]
    last = historic[-1]
    recent_mean = mean(historic[-4:])
    naive_mae = mean(abs(value - last) for value in holdout)
    mean_mae = mean(abs(value - recent_mean) for value in holdout)
    use_mean = mean_mae <= naive_mae
    point = round(mean(counts[-4:]) if use_mean else counts[-1], 1)
    model = "Recent four-period mean" if use_mean else "Last-period count"
    chosen_mae = round(min(naive_mae, mean_mae), 1)
    start = analytics.period.end + timedelta(days=1)
    rows = [
        {"label": (start + timedelta(weeks=i)).strftime("%d %b").lstrip("0"), "referrals": point,
         "low": round(max(0, point - chosen_mae), 1), "high": round(point + chosen_mae, 1)}
        for i in range(horizon)
    ]
    evidence = analytics.proof(
        "demand_forecast", "Modeled weekly arrivals",
        {"weekly_point": point, "model": model, "naive_mae": round(naive_mae, 1), "mean_mae": round(mean_mae, 1),
         "holdout_periods": 4, "future_periods": rows}, "referrals / week", ["referrals"], len(counts),
        "Demand outlook comparing a recent mean to a last-observation benchmark.",
        "Compare fixed-origin predictions on the final four periods by MAE. Refit the better model on all available periods.",
        limitations=("The range shows ± holdout MAE as a historical error guide.",
                     "The outlook assumes the latest demand level continues."), kind="projection",
    )
    end = start + timedelta(days=7 * horizon - 1)
    chart = analytics.chart(
        "demand-forecast", "line", "Projected weekly referral demand",
        [Series(key="referrals", label="Projected referrals", unit="referrals"),
         Series(key="low", label="Lower error guide", unit="referrals"),
         Series(key="high", label="Upper error guide", unit="referrals")],
        rows, evidence, period=Period(start=start, end=end), notes=evidence.limitations,
    )
    return Report(
        "This outlook holds the selected recent demand level steady.",
        [finding(evidence, f"The model projects {numeric(point)} weekly referrals. {model} had a holdout mean absolute "
                 f"error of {numeric(chosen_mae)} referrals per week.", projection=True)], [chart], evidence.limitations,
    )


def analyze(operation: Operation, analytics: Analytics, context: Context, message: str) -> Report:
    if operation in {"decision", "investigate"}:
        result = investigation(analytics)
        if operation == "decision" and not context.target:
            result.summary = (
                "Consider existing capacity and intake delays before adding staff. Set a wait or backlog target to compare plans."
            )
        return result
    if operation == "departments":
        evidence, chart = analytics.department_chart()
        measured = [row for row in chart.rows if row["median"] is not None]
        result = Report("Compare completed first waits across the selected source departments.", charts=[chart])
        if measured:
            top = measured[0]
            names = ", ".join(row["label"] for row in measured if row["median"] == top["median"])
            result.findings.append(finding(evidence, f"Highest measured median first wait: {format_wait(top['median'])} "
                                           f"across {names}."))
        return result
    if operation == "waits":
        evidence, chart = analytics.wait()
        if not evidence.value:
            return Report("This window has too few completed first visits for a wait distribution.", charts=[chart])
        values = evidence.value
        return Report("First waits use the original request date and the first attended visit.",
                      [finding(evidence, f"Median {format_wait(values['median_days'])}, mean "
                               f"{format_wait(values['mean_days'])}, P90 {format_wait(values['p90_days'])}. "
                               f"{numeric(values['over_21'])} completed waits exceeded 21 days.")], [chart])
    if operation == "backlog":
        evidence = analytics.backlog()
        value = evidence.value
        return Report("The backlog covers open referrals at the end of the selected period.", [
            finding(evidence, f"{numeric(value['end'])} referrals were pending, including "
                    f"{numeric(value['pending_over_21'])} older than 21 days.")
        ] if value else [])
    if operation == "referrals":
        evidence = analytics.volume()
        _, chart = analytics.trend()
        value = evidence.value
        if not value:
            return Report("Referral volumes are unavailable for this scope.", charts=[chart])
        growth = value["growth_pct"]
        comparison = f" A {growth:+.1f}% change from the prior window." if growth is not None else ""
        return Report("Weekly intake is based on unique referral records.", [
            finding(evidence, f"{numeric(value['current'])} new referrals entered during the selected period.{comparison}")
        ], [chart], evidence.limitations)
    if operation == "capacity":
        evidence = analytics.capacity()
        value = evidence.value
        if not value:
            return Report("The selected period has no recorded routine slots.")
        rows = [{"label": name, "count": value[key]} for name, key in [
            ("Attended", "attended"), ("Advance cancellation", "advance_cancel"),
            ("Late cancellation", "late_cancel"), ("No-show", "no_show"), ("Unallocated", "unallocated"),
        ]]
        chart = analytics.chart("capacity", "bar", "Shared slot outcomes",
                                [Series(key="count", label="Slots", unit="slots")], rows, evidence)
        return Report("The shared routine schedule shows where clinical time went unused.", [
            finding(evidence, f"{numeric(value['unused'])} of {numeric(value['scheduled'])} slots went unused. "
                    f"{numeric(value['recoverable'])} had an advance cancellation. The no-show rate was "
                    f"{numeric(value['no_show_rate'])}% of booked appointments.")
        ], [chart], evidence.limitations)
    if operation == "funnel":
        evidence, chart = analytics.funnel()
        stages = analytics.stage_delay()
        findings = []
        if evidence.value:
            count = evidence.value["pending"]
            findings.append(finding(evidence, f"{numeric(count)} referrals from this intake cohort remained open."))
        if stages.value:
            findings.append(finding(stages, f"Median processing-to-ready time was "
                                    f"{format_wait(stages.value['processing_to_ready'])}."))
        return Report("Follow one intake cohort through each support stage.", findings, [chart], evidence.limitations)
    if operation == "quality":
        evidence = analytics.quality()
        value = evidence.value
        return Report("Processing timestamps determine how much of the intake delay can be measured.",
                      [finding(evidence, f"{numeric(value['missing_processing'])} of {numeric(value['ready'])} "
                               "referrals that reached ready have no processing timestamp.")] if value else [],
                      limitations=evidence.limitations)
    if operation == "forecast":
        match = re.search(r"\bnext\s+(\d+)\s+weeks?\b", message.lower())
        return forecast(analytics, min(max(1, int(match[1])), 12) if match else 4)
    raise ValueError("Unsupported analysis operation.")
