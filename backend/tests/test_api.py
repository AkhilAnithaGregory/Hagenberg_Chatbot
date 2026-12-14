from fastapi.testclient import TestClient

import main
import config

client = TestClient(main.app)


def test_packaged_data_dir_copies_bundled_database(monkeypatch, tmp_path):
    bundle_root = tmp_path / "bundle"
    bundled_database = bundle_root / "chroma_db"
    bundled_database.mkdir(parents=True)
    (bundled_database / "index.marker").write_text("bundled")
    user_data = tmp_path / "user-data"
    monkeypatch.setattr(config.sys, "frozen", True, raising=False)
    monkeypatch.setattr(config, "_application_root", lambda: bundle_root)
    monkeypatch.setattr(config.sys, "platform", "darwin")
    monkeypatch.setenv("HAGENBERG_DATA_DIR", str(user_data))

    result = config._default_data_dir(bundle_root)

    assert result == user_data
    assert (user_data / "chroma_db" / "index.marker").read_text() == "bundled"


def test_health_reports_service_states(monkeypatch):
    monkeypatch.setattr(
        main,
        "database_status",
        lambda: {"ready": True, "documents": 12, "error": None},
    )

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"models": [{"name": main.settings.ollama_model}]}

    monkeypatch.setattr(main.httpx, "get", lambda *args, **kwargs: Response())
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["ready"] is True
    assert response.json()["database"]["documents"] == 12


def test_health_reports_missing_model(monkeypatch):
    monkeypatch.setattr(
        main,
        "database_status",
        lambda: {"ready": False, "documents": 0, "error": "missing"},
    )

    class Response:
        def raise_for_status(self):
            pass

        def json(self):
            return {"models": []}

    monkeypatch.setattr(main.httpx, "get", lambda *args, **kwargs: Response())
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["ollama"]["reachable"] is True
    assert response.json()["ollama"]["model_available"] is False
    assert response.json()["ready"] is False


def test_chat_rejects_empty_question():
    response = client.post("/chat", json={"question": "  "})
    assert response.status_code == 422


def test_chat_reports_missing_database(monkeypatch):
    monkeypatch.setattr(
        main,
        "database_status",
        lambda: {"ready": False, "documents": 0, "error": "missing"},
    )
    response = client.post("/chat", json={"question": "How do I connect to Wi-Fi?"})
    assert response.status_code == 503
    assert "database is not ready" in response.json()["detail"]


def test_chat_returns_answer_and_sources(monkeypatch):
    monkeypatch.setattr(
        main,
        "database_status",
        lambda: {"ready": True, "documents": 12, "error": None},
    )
    monkeypatch.setattr(
        main,
        "answer_question",
        lambda question, history: {
            "answer": "See [wifi.pdf, page 2].",
            "sources": [{"filename": "wifi.pdf", "page": 2}],
        },
    )
    response = client.post(
        "/chat",
        json={"question": "How do I connect to Wi-Fi?", "history": []},
    )
    assert response.status_code == 200
    assert response.json()["sources"][0]["page"] == 2
