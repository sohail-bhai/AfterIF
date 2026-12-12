"""Audit the demo source manifest against the normalized local database."""
import sqlite3

from .analytics import Analytics
from .data.repository import Repository
from .data.seed import DEPARTMENTS, VERSION, connect
from .schemas import Contract, Evidence, Period, Scope


class Source(Contract):
    department: str
    schema_id: int
    system: str
    count: int
    mapped: bool


class Connection(Contract):
    version: str
    tables: list[str]
    weeks: int
    referrals: int
    appointments: int
    slots: int
    missing_processing: int
    incomplete_paths: int
    sources: list[Source]
    receipt: Evidence


def validate_demo(repo: Repository) -> Connection:
    if not repo.path.is_file():
        raise ValueError("The local demo file is unavailable.")
    required = {"dataset", "departments", "counsellors", "referrals", "referral_events", "slots", "appointments"}
    data = repo.dataset
    scope = Scope(period=Period(start=data.history_start, end=data.as_of))
    bounds = (data.history_start.isoformat(), data.as_of.isoformat())
    try:
        with connect(repo.path) as db:
            tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
            if not required <= tables:
                raise ValueError("Demo tables missing. Check " + ", ".join(sorted(required - tables)))
            meta = db.execute("SELECT * FROM dataset WHERE id = 1").fetchone()
            if not meta or meta["version"] != VERSION or any(meta[k] != v for k, v in data.model_dump(mode="json").items()):
                raise ValueError("Demo metadata changed. Reload the workspace.")
            sources = []
            known = {key: (family, schema) for key, _, family, schema, _ in DEPARTMENTS}
            for row in db.execute("""
                SELECT d.*, COUNT(r.id) AS n,
                       COUNT(DISTINCT substr(r.source_reference, 1, instr(r.source_reference, '-') - 1)) AS formats,
                       MIN(substr(r.source_reference, 1, instr(r.source_reference, '-') - 1)) AS prefix
                FROM departments d LEFT JOIN referrals r ON d.id = r.department_id
                  AND r.requested_on BETWEEN ? AND ?
                GROUP BY d.id ORDER BY d.name""", bounds):
                key = row["id"]
                family, schema = known.get(key, ("", 0))
                mapped = (row["source_schema"] == schema and row["source_system"] == f"{key}-{family}"
                          and row["formats"] == 1 and row["prefix"] == family.upper())
                sources.append(Source(department=key, schema_id=row["source_schema"], system=row["source_system"],
                                      count=row["n"], mapped=mapped))
            if len(sources) != len(known) or not all(s.mapped and s.count for s in sources):
                raise ValueError("Incomplete department coverage or source schema mismatch.")
            appointments = db.execute("""
                SELECT COUNT(*) FROM appointments a JOIN slots s ON s.id = a.slot_id
                WHERE s.slot_on BETWEEN ? AND ?""", bounds).fetchone()[0]
            covered = db.execute("""
                SELECT COUNT(DISTINCT CAST((julianday(requested_on) - julianday(?)) / 7 AS INTEGER))
                FROM referrals WHERE requested_on BETWEEN ? AND ?""", (bounds[0], *bounds)).fetchone()[0]
        a = Analytics(repo, scope)
    except sqlite3.Error as exc:
        raise ValueError("Unable to read the local demo schema.") from exc
    if not appointments or not a.slots or covered != ((data.as_of - data.history_start).days + 1) // 7:
        raise ValueError("Incomplete referral history, appointment or capacity records.")
    missing = a.quality().missing_n
    incomplete = 0
    for r in a.visits:
        events = [r.requested, r.processing, r.ready, r.booked, r.attended]
        if None in events or events != sorted(events):
            incomplete += 1
    values = dict(version=data.version, tables=sorted(required & tables), weeks=covered, referrals=len(a.intake),
                  appointments=appointments, slots=len(a.slots), missing_processing=missing, incomplete_paths=incomplete,
                  sources=[s.model_dump() for s in sources])
    receipt = a.proof("demo_validation", "Local source checks", values, "records", sorted(required), len(a.intake),
                      "Published synthetic history in SQLite, excluding warm-up arrivals.",
                      "Validate manifest, source schemas and reference prefixes. Count arrivals by request, bookings "
                      "and capacity by service date. Check missing processing among ready arrivals and ordered completed paths.",
                      missing=incomplete)
    return Connection(**values, receipt=receipt)
