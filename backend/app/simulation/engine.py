import heapq
import math
import random
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import mean, median

from ..analytics import Analytics, quantile
from ..data.repository import Repository
from ..data.seed import BOOKING_LEAD_DAYS
from ..schemas import Scope, Scenario
from .contracts import Outcome, Plan


MASK = (1 << 64) - 1


def uniform(seed: int, ticket_id: int, attempt: int, stream: int = 0) -> float:
    # Independent streams for attendance, retry recovery and weekday eligibility.
    state = (seed + 0x9E3779B97F4A7C15 * ticket_id + 0xD1B54A32D192ED03 * attempt + 0x94D049BB133111EB * stream) & MASK
    state = ((state ^ (state >> 30)) * 0xBF58476D1CE4E5B9) & MASK
    state = ((state ^ (state >> 27)) * 0x94D049BB133111EB) & MASK
    return ((state ^ (state >> 31)) >> 11) / (1 << 53)


@dataclass(frozen=True)
class Ticket:
    id: int
    department: str
    requested: int
    eligible: int
    admin_days: int


@dataclass(frozen=True)
class Snapshot:
    start: date
    pending: tuple[Ticket, ...]
    weekday_slots: tuple[tuple[int, ...], ...]
    weekday_arrivals: tuple[float, ...]
    departments: tuple[str, ...]
    weights: tuple[int, ...]
    turnaround: dict[str, tuple[int, ...]]
    show_rate: float
    advance_rate: float
    selected: frozenset[str]
    arrivals_per_week: float
    first_visits_per_week: float


def load_snapshot(repository: Repository, scope: Scope) -> Snapshot:
    full = Analytics(repository, Scope(period=scope.period))
    days = (scope.period.end - scope.period.start).days + 1
    if days < 28:
        raise ValueError("A plan needs at least four weeks of baseline history.")
    days = min(days, 56)
    start = scope.period.end + timedelta(days=1)
    earlier = start - timedelta(days=days)
    arrivals = [ref for ref in full.intake if ref.requested >= earlier]
    slots = [slot for slot in full.slots if slot.day >= earlier]
    appointments = [slot for slot in slots if slot.outcome]
    if not arrivals or not appointments:
        raise ValueError("The baseline needs recorded referrals and booked routine slots.")

    counts = Counter(ref.department for ref in arrivals)
    days_per_weekday = Counter((earlier + timedelta(days=i)).weekday() for i in range(days))
    arrivals_by_weekday = Counter(ref.requested.weekday() for ref in arrivals)
    turnaround: dict[str, list[int]] = defaultdict(list)
    for ref in arrivals:
        if ref.ready and ref.ready >= ref.requested:
            turnaround[ref.department].append((ref.ready - ref.requested).days)
    pooled_delays = tuple(delay for delays in turnaround.values() for delay in delays) or (7,)
    departments = tuple(item.id for item in repository.departments)
    delays = {key: tuple(turnaround[key]) or pooled_delays for key in departments}
    per_day_staff = Counter((slot.day, slot.clinician) for slot in slots)
    clinicians = sorted({slot.clinician for slot in slots})
    schedule = tuple(
        tuple(round(median(
            per_day_staff[(earlier + timedelta(days=i), staff)]
            for i in range(days) if (earlier + timedelta(days=i)).weekday() == weekday
        )) for staff in clinicians)
        for weekday in range(7)
    )
    pending = []
    for referral in full.pending:
        requested = (referral.requested - start).days
        if referral.ready:
            release = (referral.ready - start).days + BOOKING_LEAD_DAYS
            admin_days = 0
        else:
            admin_days = max(1, round(median(delays[referral.department])) + requested)
            release = admin_days + BOOKING_LEAD_DAYS
        pending.append(Ticket(referral.id, referral.department, requested, release, admin_days))
    selected = frozenset(repository.selected_departments(scope))
    if not selected:
        raise ValueError("Select at least one source department for the goal.")
    return Snapshot(
        start, tuple(pending), schedule, tuple(arrivals_by_weekday[w] / days_per_weekday[w] for w in range(7)),
        departments, tuple(counts[key] for key in departments), delays,
        sum(slot.outcome == "attended" for slot in appointments) / len(appointments),
        sum(slot.recoverable for slot in appointments) / len(appointments), selected,
        sum(ref.department in selected for ref in arrivals) * 7 / days,
        sum(ref.department in selected and ref.attended is not None and earlier <= ref.attended < start
            for ref in full.visits) * 7 / days,
    )


@dataclass(frozen=True)
class Future:
    scenario: Scenario
    seed: int
    horizon: int
    arrivals: tuple[Ticket, ...]
    weekday: tuple[int, ...]
    slots: tuple[int, ...]


def future(snapshot: Snapshot, scenario: Scenario, seed: int, horizon_weeks: int, *, noisy: bool) -> Future:
    rng = random.Random(seed)
    horizon = horizon_weeks * 7
    weekdays = tuple((snapshot.start.weekday() + day) % 7 for day in range(horizon))
    arrivals = []
    slots = []
    for day, weekday in enumerate(weekdays):
        exam_start = min(14, horizon - 7)
        demand = 20 if scenario.name in {"high_demand", "combined"} else scenario.demand_increase_pct
        if scenario.name == "exams" and exam_start <= day < exam_start + 14:
            demand = 35
        unavailable = 2 if scenario.name in {"staff_shortage", "combined"} else scenario.staff_unavailable
        rates = snapshot.weekday_slots[weekday]
        slots.append(sum(rates[:max(0, len(rates) - unavailable)]))
        expected = snapshot.weekday_arrivals[weekday] * (1 + demand / 100)
        amount = max(0, round(rng.gauss(expected, math.sqrt(expected)))) if noisy and expected else round(expected)
        departments = rng.choices(snapshot.departments, weights=snapshot.weights, k=amount) if amount else []
        for department in departments:
            delay = rng.choice(snapshot.turnaround[department])
            arrivals.append(Ticket(-1 - len(arrivals), department, day, day + delay + BOOKING_LEAD_DAYS, delay))
    return Future(scenario, seed, horizon, tuple(arrivals), weekdays, tuple(slots))


@dataclass(frozen=True)
class Cohort:
    completed: int
    p90: float | None
    completion: float
    overdue: float


@dataclass(frozen=True)
class Run:
    outcome: Outcome
    cohort: dict[str, Cohort]
    weekly_pending: tuple[int, ...] = ()


def simulate(snapshot: Snapshot, scenario: Future, plan: Plan, *, delay_weeks: int = 0) -> Run:
    if not 0 <= delay_weeks * 7 < scenario.horizon:
        raise ValueError("Choose a delay inside the evaluation horizon.")
    start_day = delay_weeks * 7
    tickets = snapshot.pending + scenario.arrivals
    intake_multiplier = plan.intake_multiplier
    recovery_probability = plan.recovery_probability
    releases = []
    for ticket in tickets:
        release = max(0, ticket.eligible)
        # A delayed intake change applies only to work still in intake at activation.
        if plan.expedite_intake and ticket.admin_days and release - BOOKING_LEAD_DAYS >= start_day:
            release -= ticket.admin_days - max(1, math.ceil(ticket.admin_days * intake_multiplier))
            if delay_weeks:
                release = max(start_day + BOOKING_LEAD_DAYS, release)
        releases.append((release, ticket.id, ticket))
    heapq.heapify(releases)
    queue = []
    attempts: Counter[int] = Counter()
    attended: dict[int, int] = {}
    booked_slots = 0
    staffed_slots = 0
    recovery_active = start_day + 7 if plan.recover_slots else scenario.horizon
    temp_active = start_day + 7 * plan.staffing_lead_weeks if plan.temporary_staff else scenario.horizon
    blocked_day = {}
    for ticket in tickets:
        draw = uniform(scenario.seed, ticket.id, 0, 2)
        blocked_day[ticket.id] = int(draw * 25) if draw < 0.2 else -1

    def pick(weekday: int, max_release: int, held: list):
        recent = []
        eligible = None
        while queue:
            item = heapq.heappop(queue)
            if blocked_day[item[1]] == weekday:
                held.append(item)
            elif item[2] <= max_release:
                eligible = item
                break
            else:
                recent.append(item)
        for item in recent:
            heapq.heappush(queue, item)
        return eligible

    def attempt(item, day: int) -> tuple[bool, float]:
        ticket = item[3]
        attempts[ticket.id] += 1
        draw = uniform(scenario.seed, ticket.id, attempts[ticket.id])
        if draw < snapshot.show_rate:
            attended[ticket.id] = day
            return True, draw
        heapq.heappush(releases, (day + 1, ticket.id, ticket))
        return False, draw

    for day, weekday in enumerate(scenario.weekday):
        held = []
        while releases and releases[0][0] <= day:
            eligible, _, ticket = heapq.heappop(releases)
            heapq.heappush(queue, (ticket.requested, ticket.id, eligible, ticket))
        daily = scenario.slots[day]
        if weekday < 5 and day >= temp_active:
            daily += plan.temporary_staff * 5
        staffed_slots += daily
        for _ in range(daily):
            item = pick(weekday, day, held)
            if item is None:
                break
            success, draw = attempt(item, day)
            can_recover = (
                not success and day >= recovery_active and item[2] <= day - 2
                and draw < snapshot.show_rate + snapshot.advance_rate
                and uniform(scenario.seed, item[1], attempts[item[1]], 1) < recovery_probability
            )
            if can_recover:
                replacement = pick(weekday, day - 1, held)
                if replacement:
                    success, _ = attempt(replacement, day)
            booked_slots += int(success)
        for item in held:
            heapq.heappush(queue, item)

    pending = {ticket.id for _, _, _, ticket in queue} | {ticket.id for _, _, ticket in releases}
    assert len(tickets) == len(pending) + len(attended) and pending.isdisjoint(attended)
    assert booked_slots == len(attended) <= staffed_slots
    waits = defaultdict(list)
    final_waits = defaultdict(list)
    ages = defaultdict(list)
    weekly_change: Counter[int] = Counter(ticket.requested // 7 for ticket in scenario.arrivals if ticket.department in snapshot.selected)
    initial = sum(ticket.department in snapshot.selected for ticket in snapshot.pending)
    end = scenario.horizon - 1
    final_start = max(0, scenario.horizon - 28)
    for ticket in tickets:
        if ticket.id in attended:
            day = attended[ticket.id]
            wait = day - ticket.requested
            waits[ticket.department].append(wait)
            if ticket.department in snapshot.selected:
                weekly_change[day // 7] -= 1
            if day >= final_start:
                final_waits[ticket.department].append(wait)
        else:
            ages[ticket.department].append(end - ticket.requested)
    selected_waits = [wait for dept in snapshot.selected for wait in waits[dept]]
    selected_final_waits = [wait for dept in snapshot.selected for wait in final_waits[dept]]
    selected_ages = [age for dept in snapshot.selected for age in ages[dept]]
    count = len(selected_waits) + len(selected_ages)
    overdue = sum(age > 21 for age in selected_ages)
    outcome = Outcome(
        arrivals=sum(ticket.department in snapshot.selected for ticket in scenario.arrivals),
        served=len(selected_waits), pending=len(selected_ages), pending_over_21=overdue,
        pending_p90_days=quantile(selected_ages, .9), mean_wait_days=round(mean(selected_waits), 1) if selected_waits else None,
        median_wait_days=quantile(selected_waits, .5), p90_wait_days=quantile(selected_waits, .9),
        final_four_week_median_days=quantile(selected_final_waits, .5),
        final_four_week_p90_days=quantile(selected_final_waits, .9),
        completed_over_21=sum(wait > 21 for wait in selected_waits),
        completion_rate=100 * len(selected_waits) / count if count else 0,
        overdue_rate=100 * overdue / count if count else 0,
        available_slots=staffed_slots, unused_slots=staffed_slots - booked_slots,
        utilization_pct=100 * booked_slots / staffed_slots if staffed_slots else None,
    )
    cohorts = {}
    for dept in snapshot.departments:
        served = len(waits[dept])
        demand = served + len(ages[dept])
        cohorts[dept] = Cohort(served, quantile(waits[dept], .9), 100 * served / demand if demand else 0,
                               100 * sum(age > 21 for age in ages[dept]) / demand if demand else 0)
    trajectory = [initial]
    for week in range(scenario.horizon // 7):
        trajectory.append(trajectory[-1] + weekly_change[week])
    assert trajectory[-1] == outcome.pending
    return Run(outcome, cohorts, tuple(trajectory))
