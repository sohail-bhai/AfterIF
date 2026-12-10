"""Deterministic day-level history for a fictitious routine appointment pool."""

import argparse
import hashlib
import heapq
import json
import random
import sqlite3
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

from ..config import load_settings


SEED = 74
VERSION = "alderbridge-74-v1"
AS_OF = date(2026, 12, 6)
HISTORY_START = AS_OF - timedelta(weeks=24) + timedelta(days=1)
SCHEMA = Path(__file__).with_name("schema.sql")

DEPARTMENTS = (
    ("engineering", "Engineering Advising", "form", 2, 4),
    ("science", "Science Advising", "form", 2, 0),
    ("business", "Business Advising", "form", 2, 0),
    ("arts", "Arts Advising", "ledger", 1, 1),
    ("wellbeing", "Student Wellbeing", "referral", 3, -1),
    ("finance", "Financial Aid", "ledger", 1, 4),
    ("housing", "Housing", "ledger", 1, 1),
    ("accessibility", "Accessibility", "referral", 3, 3),
    ("international", "International Student Support", "form", 2, 2),
    ("academic", "Academic Skills", "ledger", 1, 1),
    ("careers", "Careers", "form", 2, 0),
    ("services", "Student Services", "referral", 3, 1),
)
EARLIER_WEEKS = (100, 96, 104, 99, 101, 97, 105, 98)
RECENT_WEEKS = (135, 143, 137, 141, 144, 139, 145, 136)
WARMUP_WEEKS = EARLIER_WEEKS[4:]
BOOKING_LEAD_DAYS = 9


@dataclass(frozen=True)
class Intake:
    requested: date
    ready: date


def offset(day: date, days: int) -> date:
    return day + timedelta(days=days)


@contextmanager
def connect(path: Path):
    connection = sqlite3.connect(path, timeout=10)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        with connection:
            yield connection
    finally:
        connection.close()


def generate(seed: int) -> dict[str, list[tuple]]:
    rng = random.Random(seed)
    rows = {
        "departments": [(key, name, f"{key}-{system}", version) for key, name, system, version, _ in DEPARTMENTS],
        "counsellors": [(staff, "routine_first") for staff in range(1, 6)],
        "referrals": [],
        "referral_events": [],
        "slots": [],
        "appointments": [],
    }
    intakes: dict[int, Intake] = {}
    releases: list[tuple[date, int]] = []
    ready_queue: list[tuple[date, int]] = []
    last_attempt: dict[int, date] = {}
    warm_start = offset(HISTORY_START, -28)
    event_rows = rows["referral_events"]

    def event(referral: int, stage: str, day: date) -> None:
        if day <= AS_OF:
            event_rows.append((len(event_rows) + 1, referral, day.isoformat(), stage))

    for week, volume in enumerate(WARMUP_WEEKS + EARLIER_WEEKS * 2 + RECENT_WEEKS):
        monday = offset(warm_start, week * 7)
        for _ in range(volume):
            department, _, family, _, lag = rng.choice(DEPARTMENTS)
            requested = offset(monday, rng.randrange(5))
            processed = offset(requested, rng.randint(1, 3))
            ready = offset(processed, max(1, rng.randint(2, 5) + lag))
            withdrawal = offset(ready, rng.randint(1, 5)) if rng.random() < 0.025 else None
            referral_id = len(intakes) + 1
            intakes[referral_id] = Intake(requested, ready)
            source_reference = f"{family.upper()}-{referral_id:05d}"
            rows["referrals"].append(
                (referral_id, department, source_reference, requested.isoformat(),
                 withdrawal.isoformat() if withdrawal and withdrawal <= AS_OF else None)
            )
            event(referral_id, "received", requested)
            if rng.random() >= 0.035:
                event(referral_id, "processing", processed)
            event(referral_id, "ready", ready)
            if withdrawal:
                event(referral_id, "withdrawn", withdrawal)
            else:
                heapq.heappush(releases, (offset(ready, BOOKING_LEAD_DAYS), referral_id))

    # The warm-up establishes open referrals with their original request dates.
    for i in range((AS_OF - warm_start).days + 1):
        day = offset(warm_start, i)
        if day.weekday() >= 5:
            continue
        while releases and releases[0][0] <= day:
            _, referral_id = heapq.heappop(releases)
            heapq.heappush(ready_queue, (intakes[referral_id].requested, referral_id))
        for counsellor, _ in rows["counsellors"]:
            for index in range(5):
                slot_id = len(rows["slots"]) + 1
                rows["slots"].append((slot_id, counsellor, day.isoformat(), 540 + 30 * index, 30))
                if not ready_queue:
                    continue
                _, referral_id = heapq.heappop(ready_queue)
                referral = intakes[referral_id]
                prior_attempt = last_attempt.get(referral_id)
                booked = max(referral.ready, offset(day, -3), offset(prior_attempt, 1) if prior_attempt else referral.ready)
                event(referral_id, "booked", booked)
                draw = rng.random()
                cancelled = None
                if draw < 0.82:
                    outcome = "attended"
                    event(referral_id, "attended_first", day)
                else:
                    if draw < 0.89 and booked < day:
                        outcome = "advance_cancel"
                        cancelled = max(booked, offset(day, -2))
                    elif draw < 0.94:
                        outcome = "late_cancel"
                        cancelled = day
                    else:
                        outcome = "no_show"
                    event(referral_id, "requeued", cancelled or day)
                    heapq.heappush(releases, (offset(day, 1), referral_id))
                    last_attempt[referral_id] = day
                rows["appointments"].append(
                    (slot_id, referral_id, slot_id, booked.isoformat(), outcome,
                     cancelled.isoformat() if cancelled else None)
                )

    return rows


def content_hash(rows: dict[str, list[tuple]]) -> str:
    encoded = json.dumps(rows, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def ensure_seed(path: Path, seed: int = SEED) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as connection:
        connection.executescript(SCHEMA.read_text(encoding="utf-8"))
        connection.execute("BEGIN IMMEDIATE")
        existing = connection.execute("SELECT * FROM dataset WHERE id = 1").fetchone()
        if existing:
            return dict(existing)
        rows = generate(seed)
        digest = content_hash(rows)
        # Table names come from the generator, and values are bound parameters.
        for table, records in rows.items():
            placeholders = ", ".join("?" for _ in records[0])
            connection.executemany(f"INSERT INTO {table} VALUES ({placeholders})", records)
        version = VERSION if seed == SEED else f"{VERSION}-seed-{seed}"
        connection.execute(
            "INSERT INTO dataset VALUES (1, ?, ?, ?, ?, ?)",
            (version, digest, seed, HISTORY_START.isoformat(), AS_OF.isoformat()),
        )
        return dict(connection.execute("SELECT * FROM dataset WHERE id = 1").fetchone())


def main() -> None:
    parser = argparse.ArgumentParser(description="Initialize or inspect the local synthetic AFTERIF database.")
    parser.add_argument("--db", type=Path, default=load_settings().db_path)
    parser.add_argument("--seed", type=int, default=SEED)
    arguments = parser.parse_args()
    print(json.dumps(ensure_seed(arguments.db, arguments.seed), indent=2))


if __name__ == "__main__":
    main()
