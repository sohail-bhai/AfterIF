from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from app.analytics import Analytics, week_scope
from app.config import Settings
from app.connection import validate_demo
from app.data.repository import Repository
from app.data.seed import connect
from app.main import create_app
from app.signals import demand_change, discover, stages
from app.simulation.compare import compare, prepare
from app.simulation.contracts import JobRequest
from app.simulation.window import intervention_window


@pytest.fixture
def repo(tmp_path):
    return Repository(tmp_path / "signals.sqlite3")


def test_demand_rules():
    assert demand_change([100] * 16) is None
    assert demand_change([100] * 8 + [85] * 8) is None
    assert demand_change([100] * 15) is None
    assert demand_change([100] * 8 + [120] * 8)["sustained"]
    assert not demand_change([100] * 8 + [120] * 8)["accelerating"]
    assert demand_change([100] * 8 + [110] * 4 + [140] * 4)["accelerating"]
    assert demand_change([100] * 15 + [155])["spike"]
    assert demand_change([100] * 8 + [110] * 8) is None


def test_history_first_and_chronological_cutoff(repo):
    cutoff = repo.dataset.as_of - timedelta(weeks=8)
    early = discover(repo, cutoff - timedelta(days=1))
    assert not early.signals and not early.outlook and early.note
    stable = discover(repo, cutoff)
    assert not {"demand", "flow", "wait", "pressure"} & {s.id for s in stable.signals}
    assert stable.outlook.pending[-1] < stable.history[-1].pending
    assert stable.outlook.crossing is None
    with connect(repo.path) as db:
        db.execute("DELETE FROM referral_events WHERE event_on > ?", (cutoff.isoformat(),))
        db.execute("UPDATE referrals SET closed_on = NULL WHERE closed_on > ?", (cutoff.isoformat(),))
        db.execute("UPDATE appointments SET outcome = 'no_show' WHERE slot_id IN "
                   "(SELECT id FROM slots WHERE slot_on > ?)", (cutoff.isoformat(),))
    repeated = discover(repo, cutoff)
    assert stable.history == repeated.history
    assert stable.outlook.pending == repeated.outlook.pending
    assert [(s.id, s.measures) for s in stable.signals] == [(s.id, s.measures) for s in repeated.signals]
    assert all(e.scope.period.end <= cutoff for e in repeated.evidence)


def test_compound_pressure_uses_verified_receipts(repo):
    briefing = discover(repo, repo.dataset.as_of)
    lead = briefing.signals[0]
    assert lead.id == "pressure"
    assert set(lead.related) == {"demand", "flow", "wait"}
    assert not set(lead.related).intersection(s.id for s in briefing.signals)
    assert {s.id for s in briefing.related} == set(lead.related)
    receipts = {e.id: e for e in briefing.evidence}
    assert all(receipts[key].data_kind == "synthetic_observed"
               for s in briefing.signals + briefing.related for key in s.evidence_ids)
    assert all(receipts[key].data_kind == "projection" for key in briefing.outlook.evidence_ids)
    assert briefing.outlook.crossing == repo.dataset.as_of + timedelta(weeks=3)
    by_label = {m.label: m.current for m in lead.measures}
    assert by_label["Still waiting"] == (briefing.history[7].pending + by_label["New referrals"]
                                         - by_label["Attended first visits"] - by_label["Withdrawals"])
    assert by_label["Scheduled slots"] > by_label["Attended first visits"]
    assert by_label["Over 21 days"] == 108
    assert by_label["Advance cancellations"] == 71
    assert all(week.pending > earlier.pending for earlier, week in zip(briefing.history[7:], briefing.history[8:]))
    assert next(s for s in briefing.signals if s.id == "source").context.scope.department_ids == ["engineering", "finance"]
    assert next(s for s in briefing.signals if s.id == "capacity").context.constraints.hiring_policy == "none"


def test_steady_median_can_hide_longer_waits(repo, monkeypatch):
    original = Analytics.wait

    def fixed_median(self):
        wait, chart = original(self)
        wait.value["median_days"] = 17
        return wait, chart

    monkeypatch.setattr(Analytics, "wait", fixed_median)
    found = discover(repo, repo.dataset.as_of)
    wait = next(s for s in found.related if s.id == "wait")
    assert "typical wait is steady" in wait.title
    assert next(m for m in wait.measures if m.label == "P90 wait").current == 25
    assert wait.context.target.metric == "p90_wait_days"


def test_interruptions_distinguish_missed_and_cancelled_visits(repo):
    end = repo.dataset.as_of
    assert "access" not in {s.id for s in discover(repo, end).signals}
    with connect(repo.path) as db:
        db.execute("UPDATE appointments SET outcome = 'no_show', cancelled_on = NULL "
                   "WHERE outcome = 'late_cancel' AND slot_id IN (SELECT id FROM slots WHERE slot_on >= ?)",
                   (week_scope(end).period.start.isoformat(),))
    signal = next(s for s in discover(repo, end).signals if s.id == "access")
    assert signal.measures[0].label == "No-shows"
    assert signal.measures[0].current > signal.measures[0].previous


def test_improving_service_suppresses_pressure(repo):
    # Re-evaluate after clearing older unresolved work over the last eight weeks.
    end = repo.dataset.as_of
    a = Analytics(repo, week_scope(end))
    pending = sorted(a.pending, key=lambda r: r.requested)
    with connect(repo.path) as db:
        db.executemany("UPDATE referrals SET closed_on = ? WHERE id = ?",
                       [((max(a.period.start, r.requested) + timedelta(days=1)).isoformat(), r.id)
                        for r in pending[:300]])
    improved = discover(repo, end)
    assert improved.history[-1].pending < improved.history[7].pending
    assert not {"flow", "pressure"} & {s.id for s in improved.signals}
    assert any(s.id == "demand" for s in improved.signals)


def test_unordered_missing_and_cohort_suppression(repo):
    a = Analytics(repo, week_scope(repo.dataset.as_of))
    quality = stages(a)
    assert quality.missing_n > 0
    with connect(repo.path) as db:
        db.execute("UPDATE referral_events SET event_on = ? WHERE stage = 'processing' AND referral_id IN "
                   "(SELECT id FROM referrals WHERE department_id = ?)", ('2020-01-01', 'engineering'))
    reduced = stages(Analytics(repo, a.scope))
    assert reduced.missing_n > quality.missing_n
    assert "engineering" not in reduced.value["intake"]
    assert all("engineering" not in s.context.scope.department_ids for s in discover(repo, repo.dataset.as_of).signals)
    with connect(repo.path) as db:
        db.execute("DELETE FROM referral_events WHERE stage = 'processing'")
    assert not {"intake", "source"} & {s.id for s in discover(repo, repo.dataset.as_of).signals}


def test_validation_counts_and_mapping_failure(repo):
    report = validate_demo(repo)
    assert sum(s.count for s in report.sources) == report.referrals == 2720
    assert len(report.sources) == 12 and report.weeks == 24
    assert report.missing_processing and report.incomplete_paths
    assert report.slots > report.appointments > 0
    with connect(repo.path) as db:
        db.execute("UPDATE departments SET source_schema = ? WHERE id = ?", (99, "arts"))
    with pytest.raises(ValueError, match="schema mismatch"):
        validate_demo(repo)


def test_api_evidence_and_context(tmp_path):
    with TestClient(create_app(Settings(tmp_path / "test.db"))) as client:
        report = client.get("/api/demo/validation").json()
        assert client.get("/api/evidence/" + report["receipt"]["id"]).json()["value"]["slots"] == report["slots"]
        assert client.get("/api/signals?as_of=2030-01-01").status_code == 422
        signals = client.get("/api/signals").json()
        assert signals["as_of"] == report["receipt"]["scope"]["period"]["end"]
        for signal in signals["signals"] + signals["related"]:
            assert client.get("/api/evidence/" + signal["evidence_ids"][0]).status_code == 200
            scope = signal["context"]["scope"]
            reply = client.post("/api/chat", json={"message": signal["question"], "signal_id": signal["id"],
                                                    "offline": True}).json()
            assert reply["status"] == "ok", (signal["id"], reply["summary"])
            assert reply["context"]["scope"] == scope
            assert reply["context"]["target"] == signal["context"]["target"]
            assert reply["summary"] == signal["summary"]
            assert set(reply["summary_evidence_ids"]) <= {e["id"] for e in reply["evidence"]}
            if signal["id"] == "pressure":
                for message in ("When did this pattern begin?", "Is the situation getting worse?",
                                "What can we do before waiting times increase further?",
                                "Can we solve this without additional staffing?"):
                    followup = client.post("/api/chat", json={"conversation_id": reply["conversation_id"],
                                                               "message": message, "offline": True}).json()
                    assert followup["status"] == "ok" and followup["findings"]
                assert followup["context"]["constraints"]["hiring_policy"] == "none"
                assert followup["preview_result_id"]
        assert client.post("/api/chat", json={"message": "Changed", "signal_id": "pressure"}).status_code == 409


def test_window_matches_existing_stress_and_seed(repo):
    context = discover(repo, repo.dataset.as_of).signals[0].context
    request = JobRequest(**context.model_dump(), scenario_set=[{"name": "normal"}, {"name": "high_demand"}],
                         samples_per_plan=2)
    result = compare(repo, prepare(repo, request))
    plan = result.candidates[0]
    window = intervention_window(repo, result, plan.plan.id)
    assert window.timing[0].outcome == plan.scenarios[1].outcome == window.demand[2].outcome
    assert window.timing[-1].outcome == result.baseline.scenarios[1].outcome
    assert len(window.timing) == 4 and len(window.demand) == 5
    assert len({row.pending[0] for row in window.timing + window.demand}) == 1
    assert len({row.outcome.arrivals for row in window.timing}) == 1
    assert all(r.pending[-1] == r.outcome.pending for r in window.timing)
    assert window.timing[0].active_weeks == window.timing[2].active_weeks + 2
    assert window.timing[0].cost == window.timing[2].cost
    assert window.timing[2].pending[:3] == window.timing[-1].pending[:3]
    assert window.timing == intervention_window(repo, result, plan.plan.id).timing
    with pytest.raises(ValueError):
        intervention_window(repo, result, "unknown")
