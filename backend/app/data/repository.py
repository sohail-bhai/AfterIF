import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Iterable

from pydantic import BaseModel

from ..schemas import Dataset, Department, Scope
from .seed import connect, ensure_seed


def day(value: str | None) -> date | None:
    return date.fromisoformat(value) if value else None


@dataclass(frozen=True)
class Referral:
    id: int
    department: str
    requested: date
    processing: date | None
    ready: date | None
    booked: date | None
    attended: date | None
    closed: date | None

    def pending(self, as_of: date) -> bool:
        return (
            self.requested <= as_of
            and (self.closed is None or self.closed > as_of)
            and (self.attended is None or self.attended > as_of)
        )


@dataclass(frozen=True)
class Slot:
    day: date
    clinician: int
    minutes: int
    outcome: str | None
    recoverable: bool


class Repository:
    def __init__(self, path: Path):
        self.path = path
        metadata = ensure_seed(path)
        del metadata["id"]
        self.dataset = Dataset(**metadata)
        with connect(self.path) as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            self.departments = [
                Department(**dict(row)) for row in connection.execute("SELECT * FROM departments ORDER BY name")
            ]

    def selected_departments(self, scope: Scope) -> set[str]:
        known = {department.id for department in self.departments}
        requested = set(scope.department_ids)
        excluded = set(scope.excluded_department_ids)
        if not (requested | excluded) <= known:
            raise ValueError("Choose a department from the metadata list.")
        return (requested or known) - excluded

    def referrals(self, scope: Scope) -> list[Referral]:
        departments = sorted(self.selected_departments(scope))
        if not departments:
            return []
        placeholders = ", ".join("?" for _ in departments)
        with connect(self.path) as connection:
            rows = connection.execute(f"""
                SELECT r.id, r.department_id, r.requested_on, r.closed_on,
                    MIN(CASE WHEN e.stage = 'processing' THEN e.event_on END) AS processing,
                    MIN(CASE WHEN e.stage = 'ready' THEN e.event_on END) AS ready,
                    MIN(CASE WHEN e.stage = 'booked' THEN e.event_on END) AS booked,
                    MIN(CASE WHEN e.stage = 'attended_first' THEN e.event_on END) AS attended
                FROM referrals r LEFT JOIN referral_events e
                  ON e.referral_id = r.id AND e.event_on <= ?
                WHERE r.requested_on <= ? AND r.department_id IN ({placeholders})
                GROUP BY r.id ORDER BY r.id
            """, (scope.period.end.isoformat(), scope.period.end.isoformat(), *departments))
            return [
                Referral(row["id"], row["department_id"], date.fromisoformat(row["requested_on"]),
                         day(row["processing"]), day(row["ready"]), day(row["booked"]),
                         day(row["attended"]), day(row["closed_on"]))
                for row in rows
            ]

    def slots(self, start: date, end: date) -> list[Slot]:
        with connect(self.path) as connection:
            rows = connection.execute("""
                SELECT s.slot_on, s.counsellor_id, s.duration_minutes, a.outcome,
                       a.cancelled_on < s.slot_on AND a.outcome = 'advance_cancel' AS recoverable
                FROM slots s LEFT JOIN appointments a ON a.slot_id = s.id
                WHERE s.slot_on BETWEEN ? AND ?
                ORDER BY s.slot_on, s.id
            """, (start.isoformat(), end.isoformat()))
            return [
                Slot(date.fromisoformat(row["slot_on"]), row["counsellor_id"],
                     row["duration_minutes"], row["outcome"], bool(row["recoverable"]))
                for row in rows
            ]

    def get(self, kind: str, id: str, owner: str) -> dict | None:
        with connect(self.path) as connection:
            row = connection.execute(
                "SELECT payload FROM local_state WHERE kind = ? AND id = ? AND owner = ?", (kind, id, owner)
            ).fetchone()
        return json.loads(row["payload"]) if row else None

    def list_records(self, kind: str, owner: str) -> list[dict]:
        with connect(self.path) as connection:
            rows = connection.execute(
                "SELECT payload FROM local_state WHERE kind = ? AND owner = ? ORDER BY rowid DESC", (kind, owner)
            ).fetchall()
        return [json.loads(row["payload"]) for row in rows]

    def save(self, kind: str, id: str, owner: str, record: BaseModel) -> None:
        self.save_batch(kind, owner, [(id, record)])

    def save_batch(self, kind: str, owner: str, records: Iterable[tuple[str, BaseModel]]) -> None:
        with connect(self.path) as connection:
            connection.executemany("""
                INSERT INTO local_state (kind, id, owner, payload) VALUES (?, ?, ?, ?)
                ON CONFLICT (kind, id) DO UPDATE SET payload = excluded.payload
                WHERE local_state.owner = excluded.owner
            """, ((kind, id, owner, record.model_dump_json()) for id, record in records))

    def interrupted_jobs(self) -> list[tuple[str, dict]]:
        with connect(self.path) as connection:
            rows = connection.execute("""
                SELECT owner, payload FROM local_state WHERE kind = 'job'
                AND json_extract(payload, '$.status') IN ('queued', 'running')
            """).fetchall()
        return [(row["owner"], json.loads(row["payload"])) for row in rows]
