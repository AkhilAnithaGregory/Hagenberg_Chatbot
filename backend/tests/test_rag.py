from langchain_core.documents import Document

import rag


def test_answer_uses_retrieved_context_and_returns_unique_sources(monkeypatch):
    docs = [
        Document(
            page_content="Connect to the campus wireless network.",
            metadata={"filename": "wifi.pdf", "page": 2},
        ),
        Document(
            page_content="The network instructions continue.",
            metadata={"filename": "wifi.pdf", "page": 2},
        ),
    ]
    monkeypatch.setattr(rag, "retrieve_documents", lambda question: docs)
    captured = {}

    def fake_chat(messages):
        captured["messages"] = messages
        return "Follow the instructions in the cited document."

    monkeypatch.setattr(rag, "_ollama_chat", fake_chat)
    result = rag.answer_question("How do I connect to Wi-Fi?")
    assert "only factual source" in captured["messages"][-1]["content"]
    assert result == {
        "answer": "Follow the instructions in the cited document.",
        "sources": [{"filename": "wifi.pdf", "page": 2}],
    }


def test_answer_does_not_call_model_without_context(monkeypatch):
    monkeypatch.setattr(rag, "retrieve_documents", lambda question: [])
    monkeypatch.setattr(
        rag, "_ollama_chat", lambda messages: (_ for _ in ()).throw(AssertionError())
    )
    result = rag.answer_question("Question with no matching document")
    assert result == {"answer": rag.NO_ANSWER, "sources": []}


def test_missing_model_is_reported(monkeypatch):
    import httpx

    def missing_model(*args, **kwargs):
        return httpx.Response(
            404, request=httpx.Request("POST", "http://localhost/api/chat")
        )

    monkeypatch.setattr(rag.httpx, "post", missing_model)
    try:
        rag._ollama_chat([{"role": "user", "content": "hello"}])
    except RuntimeError as exc:
        assert "not installed" in str(exc)
    else:
        raise AssertionError("A missing Ollama model must be reported")
