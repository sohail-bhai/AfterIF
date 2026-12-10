from fastapi.testclient import TestClient

from app.config import Settings
from app.main import SESSION_COOKIE, create_app


def test_demo_reset_rotates_workspace_without_deleting_records(tmp_path):
    app = create_app(Settings(db_path=tmp_path / "reset.db"))
    with TestClient(app) as client:
        answer = client.post("/api/chat", json={"message": "How many referrals came in?"}).json()
        old_workspace = client.cookies.get(SESSION_COOKIE)
        assert old_workspace
        response = client.post("/api/workspace/reset", json={})
        assert response.status_code == 200
        assert old_workspace != client.cookies.get(SESSION_COOKIE)
        assert client.get("/api/conversations/" + answer["conversation_id"]).status_code == 404
        assert app.state.repository.get("conversation", answer["conversation_id"], old_workspace) is not None


def test_forced_offline_investigation_when_provider_is_configured(tmp_path, monkeypatch):
    def unexpected_provider(*args, **kwargs):
        raise AssertionError("The offline request reached the external provider path.")

    monkeypatch.setattr("app.investigation.provider_investigation", unexpected_provider)
    settings = Settings(db_path=tmp_path / "offline.db", llm_base_url="http://127.0.0.1",
                        llm_model="test", llm_api_key="test")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").json()["provider_mode"] == "configured"
        response = client.post("/api/chat", json={
            "message": "Why are first appointments taking so long?", "offline": True,
        })
        assert response.status_code == 200
        assert response.json()["provider_mode"] == "demo"
        assert response.json()["findings"]
