from datetime import timedelta

from app.analytics import Analytics, week_scope
from app.data.repository import Repository
from app.data.seed import SEED, content_hash, ensure_seed, generate


def test_seed_is_idempotent_and_repeats_across_databases(tmp_path):
    original = ensure_seed(tmp_path / "original.sqlite3")
    repeated = ensure_seed(tmp_path / "original.sqlite3", SEED + 1)
    fresh = ensure_seed(tmp_path / "fresh.sqlite3")
    assert original == repeated == fresh
    assert original["content_hash"] == content_hash(generate(SEED))
    assert original["content_hash"] != content_hash(generate(SEED + 1))


def test_source_records_chronology_capacity_and_unique_first_visits():
    tables = generate(SEED)
    assert len(tables["departments"]) == 12
    assert len({row[2] for row in tables["departments"]}) == 12
    assert len({(row[1], row[2]) for row in tables["referrals"]}) == len(tables["referrals"])
    requested = {row[0]: row[3] for row in tables["referrals"]}
    scheduled = {row[0]: row[2] for row in tables["slots"]}
    assert len({(row[1], row[2], row[3]) for row in tables["slots"]}) == len(scheduled)
    assert all(requested[ref] <= when <= "2026-12-06" for _, ref, when, _ in tables["referral_events"])
    attended = set()
    appointment_slots = set()
    for _, referral, slot, booked, outcome, cancelled in tables["appointments"]:
        assert slot not in appointment_slots
        assert requested[referral] <= booked <= scheduled[slot]
        appointment_slots.add(slot)
        if outcome == "attended":
            assert referral not in attended
            attended.add(referral)
        if cancelled:
            assert booked <= cancelled <= scheduled[slot]


def test_metric_definition_and_backlog_reconciliation(tmp_path):
    repo = Repository(tmp_path / "metrics.sqlite3")
    scope = week_scope(repo.dataset.as_of)
    analysis = Analytics(repo, scope)
    volume = analysis.volume().value
    assert (volume["current"], volume["previous"], volume["growth_pct"]) == (1120, 800, 40)
    first = analysis.wait()[0].value
    assert first["median_days"] == 21
    assert first["p90_days"] == 25
    backlog = analysis.backlog().value
    assert backlog["end"] == backlog["start"] + backlog["new_referrals"] - backlog["attended"] - backlog["withdrawals"]
    assert backlog["end"] == 516
    assert backlog["pending_over_21"] == 108
    evidence, trend = analysis.trend()
    assert sum(row["referrals"] for row in trend.rows) == volume["current"]
    assert sum(row["attended"] for row in trend.rows) == analysis.throughput().value == 812
    assert evidence.id in trend.evidence_ids
    capacity = analysis.capacity().value
    assert capacity["recoverable"] <= capacity["unused"] == capacity["scheduled"] - capacity["attended"]
    funnel, _ = analysis.funnel()
    assert funnel.value["stages"][0]["count"] == volume["current"]
    assert all(a["count"] >= b["count"] for a, b in zip(funnel.value["stages"], funnel.value["stages"][1:]))
    assert analysis.quality().value["missing_processing"] > 0
    day_before = scope.period.start - timedelta(days=1)
    assert sum(ref.pending(day_before) for ref in analysis.referrals) == backlog["start"]
