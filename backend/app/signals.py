"""Weekly, aggregate access review. All windows close at the selected date."""
from collections import Counter
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import mean, median

from .analytics import Analytics, EVENTS, MIN_SAMPLE, SLOTS, quantile, week_scope
from .analyst import forecast
from .data.repository import Repository
from .data.seed import connect
from .schemas import Constraints, Context, Contract, Evidence, Goal, Period, Scope


@dataclass(frozen=True)
class Policy:
    weeks: int = 8
    persistent: int = 6
    demand_pct: int = 15
    acceleration_points: int = 10
    spike_mad: int = 3
    spike_pct: int = 25
    queue_gain: int = 30
    delay_days: int = 3
    late_points: int = 5
    stage_days: int = 2
    source_gap: int = 2
    cancellation_pct: int = 4
    rate_points: int = 2
    min_coverage: float = .8
    queue_watch_pct: int = 20


RULE = Policy()


class Measure(Contract):
    label: str
    previous: float
    current: float
    unit: str = ""


class Signal(Contract):
    id: str
    title: str
    scope_label: str
    summary: str
    consequence: str
    limitation: str
    action: str
    question: str
    rule: str
    measures: list[Measure]
    evidence_ids: list[str]
    context: Context
    related: list[str] = []


class Week(Contract):
    end: date
    referrals: int
    attended: int
    pending: int
    slots: int
    ready: int


class Outlook(Contract):
    demand: list[float]
    pending: list[int]
    error: float
    watch: int
    crossing: date | None
    evidence_ids: list[str]


class Briefing(Contract):
    version: str
    content_hash: str
    as_of: date
    period: Period | None = None
    previous: Period | None = None
    history: list[Week] = []
    signals: list[Signal] = []
    related: list[Signal] = []
    evidence: list[Evidence] = []
    outlook: Outlook | None = None
    note: str = ""


def demand_change(counts: list[int]):
    if len(counts) != RULE.weeks * 2 or min(counts) < MIN_SAMPLE:
        return None
    old, now = counts[:RULE.weeks], counts[RULE.weeks:]
    growth = round(100 * (sum(now) / sum(old) - 1), 1)
    sustained = growth >= RULE.demand_pct and sum(n > mean(old) for n in now) >= RULE.persistent
    # Compare consecutive four-week growth rates, distinguishing a step from acceleration.
    blocks = [sum(counts[i:i + 4]) for i in range(0, len(counts), 4)]
    rates = [round(100 * (b / a - 1), 1) for a, b in zip(blocks, blocks[1:])]
    reference = counts[-9:-1]
    center = median(reference)
    mad = median(abs(n - center) for n in reference)
    spike = now[-1] > center + max(RULE.spike_mad * mad, center * RULE.spike_pct / 100)
    if not (sustained or spike):
        return None
    accelerating = sustained and rates[-1] >= max(0, rates[-2]) + RULE.acceleration_points
    return dict(growth=growth, rates=rates, accelerating=accelerating, spike=spike,
                sustained=sustained, median=center, mad=mad)


def stages(a: Analytics):
    names = ["Receipt to processing", "Processing to ready", "Ready to booking", "Booking to first visit"]
    values = {name: [] for name in names}
    intake = {}
    excluded = 0
    for ref in a.visits:
        dates = [ref.requested, ref.processing, ref.ready, ref.booked, ref.attended]
        if None in dates or dates != sorted(dates):
            excluded += 1
            continue
        for name, left, right in zip(names, dates, dates[1:]):
            values[name].append((right - left).days)
        intake.setdefault(ref.department, []).append((ref.ready - ref.requested).days)
    n = len(a.visits) - excluded
    medians = {key: median(v) for key, v in values.items()} if n >= MIN_SAMPLE else {}
    sources = {key: {"days": median(v), "n": len(v)} for key, v in intake.items() if len(v) >= MIN_SAMPLE}
    return a.proof("access_stages", "Completed pathways", {"stages": medians, "intake": sources},
                   "days", EVENTS, n, "Median stage times for completed first visits. Intake spans receipt to ready.",
                   "Use ordered dates only, earliest booking and at least ten complete paths per source.",
                   missing=excluded, limitations=("Completed paths exclude everyone still waiting.",))


def activity(a: Analytics):
    with connect(a.repository.path) as db:
        repeated = db.execute("""
            SELECT COUNT(*) FROM (
                SELECT referral_id FROM referral_events
                WHERE stage = 'requeued' AND event_on BETWEEN ? AND ?
                GROUP BY referral_id HAVING COUNT(*) >= 2
            )""", (a.period.start.isoformat(), a.period.end.isoformat())).fetchone()[0]
    ages = [(a.period.end - ref.requested).days for ref in a.pending]
    opportunities = Counter((s.day - a.period.start).days // 7 for s in a.slots if s.recoverable)
    return a.proof("service_access", "Access and reuse opportunities", {
        "approaching": sum(14 <= age <= 21 for age in ages),
        "repeated": repeated if not 0 < repeated < MIN_SAMPLE else None,
        "late_share": round(100 * sum(age > 21 for age in ages) / len(ages), 1) if len(ages) >= MIN_SAMPLE else None,
        "recovery_weeks": len(opportunities),
    }, "referrals / % / weeks", EVENTS + SLOTS, len(a.intake),
        "Pending ages, repeat requeues and advance cancellations in the shared pool.",
        "Count pending aged 14–21, percent pending over 21, referrals requeued twice or more in-window "
        "and weeks with at least one cancellation before the service date.")


def weekly(a: Analytics) -> list[Week]:
    rows = a.trend()[0].value
    weeks = []
    for row in rows:
        start, end = date.fromisoformat(row["from"]), date.fromisoformat(row["to"])
        if any((row[key] or 0) < MIN_SAMPLE for key in ("referrals", "attended")):
            return []
        weeks.append(Week(end=end, referrals=row["referrals"], attended=row["attended"],
                          pending=sum(ref.pending(end) for ref in a.referrals),
                          slots=sum(start <= slot.day <= end for slot in a.slots),
                          ready=sum(bool(r.ready and start <= r.ready <= end) for r in a.referrals)))
    return weeks


def project(history: Analytics, current: Analytics, backlog: dict) -> Outlook | None:
    if backlog["withdrawals"] is None or backlog["end"] < MIN_SAMPLE:
        return None
    forecast(history)
    demand = history.evidence[-1]
    if demand.metric_id != "demand_forecast":
        return None
    exits = (backlog["attended"] + backlog["withdrawals"]) / RULE.weeks
    arrivals = [row["referrals"] for row in demand.value["future_periods"]]
    queue = backlog["end"]
    watch = round(queue * (1 + RULE.queue_watch_pct / 100))
    pending = []
    crossing = None
    for index, volume in enumerate(arrivals, 1):
        queue = max(0, queue + volume - exits)
        pending.append(round(queue))
        if crossing is None and pending[-1] >= watch:
            crossing = current.period.end + timedelta(weeks=index)
    receipt = current.proof("queue_outlook", "Four-week queue outlook",
                            dict(pending=pending, weekly_exits=exits, watch=watch, crossing=crossing and crossing.isoformat(),
                                 demand=arrivals), "referrals", EVENTS, RULE.weeks,
                            "Conditional stock projection at recent mean weekly exits.",
                            "Add projected intake and subtract mean visits plus withdrawals each week, floor at zero. "
                            "Watch line is 20% above today's pending count, rounded to whole referrals.",
                            kind="projection", limitations=("Assumes unchanged service. Demand error is not a queue interval.",))
    return Outlook(demand=arrivals, pending=pending, error=demand.value["selected_mae"], watch=watch,
                   crossing=crossing, evidence_ids=[demand.id, receipt.id])


def discover(repo: Repository, end: date) -> Briefing:
    data = repo.dataset
    if not data.history_start <= end <= data.as_of:
        raise ValueError("Choose a date in the published history.")
    result = Briefing(version=data.version, content_hash=data.content_hash, as_of=end)
    scope = week_scope(end, 2 * RULE.weeks)
    if scope.period.start < data.history_start:
        result.note = "Two complete eight-week windows are needed for comparison."
        return result
    history = Analytics(repo, scope)
    result.history = weekly(history)
    if not result.history or any(w.slots < MIN_SAMPLE or w.pending < MIN_SAMPLE for w in result.history):
        result.note = "Weekly referral, visit, capacity or queue coverage is insufficient."
        result.history = []
        return result
    current = Analytics(repo, week_scope(end, RULE.weeks))
    prior = Analytics(repo, week_scope(end - timedelta(weeks=RULE.weeks), RULE.weeks))
    result.period, result.previous = current.period, prior.period
    windows = prior, current
    queues = [a.backlog() for a in windows]
    waits = [a.wait()[0] for a in windows]
    capacities = [a.capacity() for a in windows]
    paths = [stages(a) for a in windows]
    access = [activity(a) for a in windows]
    before, now = [item.value for item in queues]
    if not before or not now:
        result.history = []
        result.note = "Queue cohorts are too small for a comparison."
        return result
    if any(not wait.value or wait.sample_n < MIN_SAMPLE for wait in waits):
        result.history = []
        result.note = "Too few valid completed waits for this review."
        return result
    counts = [week.referrals for week in result.history]
    change = demand_change(counts)
    activity_proof = history.proof("signal_history", "Weekly service and demand",
                                   dict(weeks=[week.model_dump(mode="json") for week in result.history], change=change),
                                   "records", EVENTS + SLOTS, len(history.intake),
                                   "Weekly referrals, visits, ready events, scheduled slots and closing queue.",
                                   "Count first events by date and unresolved referrals at each week end. "
                                   "Compare four-week growth rates and the final week against its preceding eight.")
    proof = [activity_proof]
    signals = result.signals

    def pair(label, receipts, key, unit=""):
        return Measure(label=label, previous=receipts[0].value[key], current=receipts[1].value[key], unit=unit)

    def add(key, title, summary, consequence, limit, action, question, rule, measures, receipts,
            *, sources=(), related=()):
        goal_scope = Scope(period=current.period, department_ids=[source.id for source in sources])
        current_wait = waits[1].value["median_days"]
        if sources:
            visits = [r for r in current.visits if r.department in goal_scope.department_ids]
            current_wait = quantile(current.wait_values(visits), .5)
        target = Goal(metric="median_first_wait_days", value=max(1, current_wait - 1))
        if key == "wait":
            target = Goal(metric="p90_wait_days", value=21)
        elif key in {"demand", "flow"}:
            target = Goal(metric="backlog_end", value=now["end"])
        constraints = Constraints(budget_inr=200000, hiring_policy="none" if key in ("capacity", "intake") else "no_permanent")
        signals.append(Signal(id=key, title=title, summary=summary, consequence=consequence,
                              scope_label=", ".join(s.name for s in sources) or "University counselling services",
                              limitation=limit, action=action, question=question, rule=rule, measures=measures,
                              evidence_ids=list(dict.fromkeys(r.id for r in receipts)),
                              context=Context(scope=goal_scope, baseline_version=data.version, target=target,
                                              constraints=constraints), related=list(related)))

    demand_rule = "Intake up 15% or more with six weeks above the prior mean, or a weekly spike above both 25% and three median absolute deviations."
    if change:
        title = "Referral growth is accelerating" if change["accelerating"] else "Referral demand has stepped up"
        if not change["sustained"]:
            title = "A spike in weekly referrals"
        trend = f"Intake changed by {change['growth']:+g}% across equal windows. Latest four-week growth was {change['rates'][-1]:+g}%."
        if change["spike"]:
            trend += " The latest week also exceeds the spike threshold."
        add("demand", title, trend, "Higher intake could absorb available first visits.",
            "The history is too short to establish seasonality.", "Check staffing and slot availability.",
            "Show weekly referrals and completed visits.", demand_rule,
            [pair("New referrals", queues, "new_referrals")], proof + queues)

    last = result.history[-RULE.weeks - 1:]
    growing = sum(b.pending > a.pending for a, b in zip(last, last[1:]))
    reconciled = all(q["withdrawals"] is not None and
                     q["start"] + q["new_referrals"] - q["attended"] - q["withdrawals"] == q["end"]
                     for q in (before, now))
    if reconciled:
        result.outlook = project(history, current, now)
    if reconciled and growing >= RULE.persistent and now["end"] - now["start"] >= RULE.queue_gain:
        add("flow", "The waiting list is growing week after week",
            f"The queue grew in {growing} of 8 weeks, even after {now['withdrawals']} withdrawals.",
            "More students could still be waiting at the end of next week.", "Scheduled slots include missed and cancelled appointments.",
            "Compare extra staffing and slot recovery.", "Compare referrals, completed visits and backlog with the previous period.",
            "At least six growing weeks and 30 additional pending referrals after reconciling exits.",
            [pair("New referrals", queues, "new_referrals"), pair("Attended first visits", queues, "attended"),
             pair("Withdrawals", queues, "withdrawals"), pair("Scheduled slots", capacities, "scheduled"),
             pair("Still waiting", queues, "end")], proof + queues + capacities)
    if not reconciled:
        result.note = "Queue reconciliation is unavailable. Flow warnings are withheld."

    wait_measures = [pair("Median wait", waits, "median_days", " days"), pair("P90 wait", waits, "p90_days", " days"),
                     pair("P90 pending age", queues, "pending_p90_days", " days"),
                     pair("Pending over 21 days", access, "late_share", "%")]
    median_move = wait_measures[0].current - wait_measures[0].previous
    if any(m.current - m.previous >= RULE.delay_days for m in wait_measures[:3]) or (
            wait_measures[-1].current - wait_measures[-1].previous >= RULE.late_points):
        wait_measures.sort(key=lambda m: m.current - m.previous, reverse=True)
        add("wait", "Long waits are growing even though the typical wait is steady" if abs(median_move) <= 1 else "Some students are waiting longer",
            f"{now['pending_over_21']} referrals have waited over 21 days. Another {access[1].value['approaching']} are at 14–21 days.",
            "More unresolved referrals could pass three weeks.", "Pending age and completed waits describe different groups.",
            "Stress-test longer waits and completion.", "Compare P90 waits and backlog with the previous period.",
            "Median or P90 wait or P90 age up three days, or late pending share up five percentage points.",
            wait_measures + [pair("Over 21 days", queues, "pending_over_21"), pair("At 14–21 days", access, "approaching")],
            queues + waits + access)

    cap = capacities[1].value
    if access[1].value["recovery_weeks"] >= RULE.persistent and cap["recoverable"] * 100 >= RULE.cancellation_pct * cap["scheduled"]:
        add("capacity", "Cancelled appointments could help students waiting",
            f"{cap['recoverable']} of {cap['unused']} unused slots were cancelled before the appointment day.",
            "An appointment can stay empty while someone else waits.", "Notice and availability limit reuse.",
            "Test slot recovery without hiring.", "How many slots go unused through cancellations and no-shows?",
            "Advance cancellations in six weeks or more and at least 4% of all scheduled slots.",
            [pair("Advance cancellations", capacities, "recoverable"), pair("Unused slots", capacities, "unused"),
             pair("No-shows", capacities, "no_show")], capacities + access)

    if all(item.sample_n >= RULE.min_coverage * len(a.visits) for item, a in zip(paths, windows)):
        old, new = [p.value["stages"] for p in paths]
        stage = max(new, key=lambda k: new[k] - old[k])
        if new[stage] - old[stage] >= RULE.stage_days:
            add("intake", "Students wait longer to get a booking after their request is ready" if stage == "Ready to booking" else f"Delays from {stage.lower()} are growing", f"The median time from {stage.lower()} rose from {old[stage]:g} to {new[stage]:g} days.",
                "Students could wait longer for their first visit.", "Only ordered, completed paths are comparable. Association cannot establish cause.",
                "Review the delay before choosing a change.", "Where do referrals stall?",
                "Stage median up two days with at least 80% ordered completed paths in both windows.",
                [Measure(label=k, previous=old[k], current=new[k], unit=" days")
                 for k in sorted(new, key=lambda key: new[key] - old[key], reverse=True)], paths)
        groups = [p.value["intake"] for p in paths]
        eligible = [d for d in repo.departments if all(d.id in group for group in groups)]
        if len(eligible) >= 3:
            common = median(groups[1][d.id]["days"] for d in eligible)
            slower = [d for d in eligible if groups[1][d.id]["days"] - common >= RULE.source_gap]
            if slower:
                slower.sort(key=lambda d: groups[1][d.id]["days"], reverse=True)
                measures = [Measure(label=d.name, previous=groups[0][d.id]["days"],
                                    current=groups[1][d.id]["days"], unit=" days") for d in slower]
                add("source", "These departments take longer to process requests",
                    f"Readiness took up to {measures[0].current:g} days at the median, versus {common:g} across eligible source medians.",
                    "A request that takes longer to process can reach scheduling later.", "Source teams share counsellors. Referral mix may differ.",
                    "Review intake handoffs and test faster processing.", "Compare intake delays and waits with the previous period.",
                    "Median intake two days above the median of at least three sources with ten ordered visits in each window.",
                    measures, paths, sources=slower)

    rates = []
    for a, q, c, rec in zip(windows, queues, capacities, access):
        rates.append({"No-shows": c.value["no_show_rate"],
                      "Withdrawals per 100 referrals": round(100 * q.value["withdrawals"] / len(a.intake), 1)
                      if q.value["withdrawals"] is not None else None,
                      "Repeat requeues per 100 referrals": round(100 * rec.value["repeated"] / len(a.intake), 1)
                      if rec.value["repeated"] is not None else None})
    flags = [Measure(label=k, previous=rates[0][k], current=v, unit="%" if k == "No-shows" else "")
             for k, v in rates[1].items() if v is not None and rates[0][k] is not None and v - rates[0][k] >= RULE.rate_points]
    if flags:
        add("access", "More interruptions before first visits", f"{flags[0].label} rose across the two windows.",
            "Repeated interruptions could add queue pressure.", "Event rates use period totals. Individual motivations are unknown.",
            "Review reminders and rebooking options.", "Show cancellations, no-shows and backlog.",
            "No-shows per 100 bookings, withdrawals or repeat requeues per 100 arrivals up at least two points.",
            flags, capacities + queues + access)

    by_id = {s.id: s for s in signals}
    if "flow" in by_id and ("wait" in by_id or "demand" in by_id):
        members = [by_id[key] for key in ("flow", "wait", "demand") if key in by_id]
        signals[:] = [s for s in signals if s not in members]
        summary = f"{now['new_referrals']:,} referrals came in. {now['attended']:,} first visits and {now['withdrawals']} withdrawals left {now['end']} still waiting."
        if "wait" in by_id:
            summary += f" {now['pending_over_21']} have waited over three weeks."
        if "capacity" in by_id:
            summary += f" Review {cap['recoverable']} advance cancellations for possible reuse."
        add("pressure", "More students are waiting for support", summary,
            "If requests keep arriving at this rate, more students could face a longer wait.",
            "Intake and visits cover different cohorts. Rebooking may help close part of the gap.",
            "Compare temporary cover with slot recovery.", "Compare referrals, completed visits, backlog and waits with the previous period.",
            "A reconciled queue increase coincides with rising demand or deteriorating waits.",
            by_id["flow"].measures + [pair("Over 21 days", queues, "pending_over_21"),
                                      pair("Advance cancellations", capacities, "recoverable")],
            proof + queues + capacities + waits + access, related=[s.id for s in members])
        result.related = members
    priority = ["pressure", "flow", "wait", "demand", "intake", "access", "source", "capacity"]
    signals.sort(key=lambda s: priority.index(s.id))
    result.evidence = [r for a in (history, prior, current) for r in a.evidence if r.metric_id != "wait_distribution"]
    return result
