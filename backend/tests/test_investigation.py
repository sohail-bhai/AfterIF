import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app import planner
from app.config import Settings
from app.main import create_app


@pytest.fixture
def demo(tmp_path):
    with TestClient(create_app(Settings(tmp_path / "investigations.sqlite3"))) as client:
        yield client


def ask(client, message, **kwargs):
    response = client.post("/api/chat", json={"message": message, **kwargs})
    assert response.status_code == 200
    return response.json()


def native(tool, arguments, id):
    return {"id": id, "type": "function", "function": {"name": tool, "arguments": json.dumps(arguments)}}


def tool_response(*calls):
    return httpx.Response(200, json={"choices": [{"message": {"tool_calls": list(calls)}}]})


def with_transport(monkeypatch, handler):
    real_client = httpx.Client

    def provider_client(**kwargs):
        return real_client(transport=httpx.MockTransport(handler), **kwargs)

    monkeypatch.setattr(planner.httpx, "Client", provider_client)


def test_native_provider_reads_a_measure_before_choosing_the_next_tool(monkeypatch, tmp_path):
    received = []

    def provider(request):
        assert request.url == "https://unit.example/v1/chat/completions"
        assert request.headers["authorization"] == "Bearer server-only-test-key"
        body = json.loads(request.content)
        assert body["model"] == "test-tool-model"
        allowed = {item["function"]["name"]: item["function"] for item in body["tools"]}
        assert set(allowed) == {
            "measure", "compare_periods", "forecast_demand", "inspect_comparison", "refine_context",
            "preview_interventions", "investigate_access", "finish_investigation",
        }
        assert all(item["strict"] and not item["parameters"]["additionalProperties"] for item in allowed.values())
        assert body["tool_choice"] == "required"
        received.append(body["messages"])
        if len(received) == 1:
            return tool_response(native(
                "measure", {"metric": "first_wait", "group_by": "department", "order_by": "p90",
                            "descending": True, "chart": "bar", "filters": None}, "wait",
            ))
        observation = json.loads(body["messages"][-1]["content"])
        assert body["messages"][-1]["role"] == "tool"
        assert observation["status"] == "ok" and observation["facts"]
        if len(received) == 2:
            assert "Engineering" in json.dumps(observation) and "Science" in json.dumps(observation)
            return tool_response(native("measure", {"metric": "stage_delay", "group_by": "department"}, "stage"))
        assert any("processing-to-ready" in item["text"] for item in observation["facts"].values())
        return tool_response(native("finish_investigation", {
            "intent": "departments", "summary_ids": ["step-1-fact-1"], "finding_ids": ["step-2-fact-1"],
            "chart_ids": ["step-1-chart-1", "step-2-chart-1"], "next_step_ids": ["step-2-action-1"],
            "followup_ids": ["step-2-followup-1"], "clarification": None,
        }, "finish"))

    with_transport(monkeypatch, provider)
    settings = Settings(tmp_path / "provider.sqlite3", "https://unit.example/v1", "test-tool-model", "server-only-test-key")
    with TestClient(create_app(settings)) as client:
        answer = ask(client, "Why does Engineering have a worse long-wait experience than Science?", trace_id="test-run")
        assert answer["provider_mode"] == "provider"
        assert answer["summary_evidence_ids"]
        assert len(answer["charts"]) == 2
        assert len(answer["next_steps"]) == 1
        assert "processing-to-ready" in answer["findings"][0]["text"]
        trace = client.get("/api/chat/progress/test-run").json()
        assert trace == answer["tool_trace"]
        assert {"measure_first_wait", "measure_stage_delay", "compose_investigation"} <= {x["tool"] for x in trace}
        for chart in answer["charts"]:
            evidence = client.get("/api/evidence/" + chart["evidence_ids"][0]).json()
            assert evidence["value"] == chart["rows"]
        outsider = TestClient(client.app)
        assert outsider.get("/api/chat/progress/test-run").json() == []
    assert len(received) == 3


def test_provider_cannot_call_unlisted_tools_or_invent_claims(monkeypatch, tmp_path):
    calls = 0

    def provider(request):
        nonlocal calls
        calls += 1
        body = json.loads(request.content)
        if calls == 1:
            return tool_response(native("read_student_records", {}, "unlisted"))
        if calls == 2:
            assert set(json.loads(body["messages"][-1]["content"])) == {"error"}
            return tool_response(native("measure", {"metric": "referrals"}, "valid"))
        return tool_response(native("finish_investigation", {
            "intent": "referrals", "summary_ids": ["forged-fact"], "finding_ids": [],
            "chart_ids": [], "next_step_ids": [], "followup_ids": [], "clarification": None,
        }, "finish"))

    with_transport(monkeypatch, provider)
    with TestClient(create_app(Settings(tmp_path / "test.sqlite3", "https://unit.example/v1", "test", "placeholder"))) as client:
        answer = ask(client, "How many referrals were submitted?")
    assert answer["provider_mode"] == "fallback"
    assert answer["status"] == "ok"
    assert "forged-fact" not in json.dumps(answer)
    assert "read_student_records" not in {step["tool"] for step in answer["tool_trace"]}


def test_offline_period_comparison_and_repeat_keep_the_measure_set(demo):
    start = ask(demo, "Compare referals and backlog from the last four weeks with the previous four weeks.")
    assert start["status"] == "ok"
    assert [chart["title"] for chart in start["charts"]] == [
        "New referrals across comparable periods", "Pending referrals across comparable periods",
    ]
    assert [row["value"] for row in start["charts"][0]["rows"]] == [556, 564]
    follow = ask(demo, "Now exclude Enginering and rerun the investigation.", conversation_id=start["conversation_id"])
    assert follow["context"]["scope"]["excluded_department_ids"] == ["engineering"]
    assert follow["context"]["scope"]["period"] == start["context"]["scope"]["period"]
    assert len(follow["charts"]) == len(start["charts"])
    assert follow["charts"][0]["rows"] != start["charts"][0]["rows"]


def test_department_tails_and_shared_capacity_keep_separate_scopes(demo):
    ranked = ask(demo, "Which department has the worst long-wait experience?")
    rows = ranked["charts"][0]["rows"]
    measured = [row for row in rows if row["p90"] is not None]
    assert [row["p90"] for row in measured] == sorted([row["p90"] for row in measured], reverse=True)
    assert all("n" in row and "overdue" in row for row in rows)
    compare = ask(demo, "Why is Enginering performing worse than Scince?")
    assert compare["context"]["scope"]["department_ids"] == ["engineering", "science"]
    assert len(compare["charts"]) == 2
    capacity = ask(demo, "Show unused capacity in Engineering and no-shows.")
    assert capacity["context"]["scope"]["department_ids"] == ["engineering"]
    assert all(receipt["scope"]["department_ids"] == [] for receipt in capacity["evidence"])


def test_conflicting_budget_and_simulation_followup(demo):
    preview = ask(demo, "Can we reduce median first wait to 18 days in eight weeks with a budget of ₹2 lakh?")
    assert preview["preview_result_id"]
    next_answer = ask(demo, "Explain why you recommended this intervention.", conversation_id=preview["conversation_id"])
    assert next_answer["referenced_simulation_id"] == preview["preview_result_id"]
    assert any("Effectiveness" in item["text"] for item in next_answer["findings"])
    conflict = ask(demo, "Use a budget of ₹1 lakh or ₹2 lakh.", conversation_id=preview["conversation_id"])
    assert conflict["status"] == "needs_clarification"
    assert conflict["context"]["constraints"]["budget_inr"] == 200_000
    assert not conflict["preview_result_id"]


def test_unlimited_and_zero_budget_phrases_stay_distinct(demo):
    uncapped = ask(demo, "Can we reduce median first wait to 20 days in 8 weeks with no budget cap?")
    assert uncapped["context"]["constraints"]["budget_inr"] is None
    zero_capped = ask(demo, "Can we reduce median first wait to 20 days in 8 weeks with zero budget?")
    assert zero_capped["context"]["constraints"]["budget_inr"] == 0
