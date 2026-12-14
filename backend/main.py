import logging
import os
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from config import settings
from rag import answer_question, database_status

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)

app = FastAPI(title="Hagenberg Campus IT Assistant", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    history: list[HistoryMessage] = Field(default_factory=list, max_length=8)

    @field_validator("question")
    @classmethod
    def question_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Question must not be empty")
        return value.strip()


@app.get("/health")
def health() -> dict:
    database = database_status()
    ollama_reachable = False
    model_available = False
    ollama_error = None
    try:
        response = httpx.get(
            f"{settings.ollama_host}/api/tags",
            timeout=min(settings.request_timeout, 5.0),
        )
        response.raise_for_status()
        ollama_reachable = True
        models = response.json().get("models", [])
        model_available = any(
            model.get("name") == settings.ollama_model for model in models
        )
        if not model_available:
            ollama_error = f"Model '{settings.ollama_model}' is not installed"
    except (httpx.HTTPError, ValueError, AttributeError) as exc:
        logger.info("Ollama health check failed: %s", exc)
        ollama_error = "Ollama is not reachable"
    return {
        "backend": {"available": True},
        "database": database,
        "ollama": {
            "reachable": ollama_reachable,
            "model": settings.ollama_model,
            "model_available": model_available,
            "error": ollama_error,
        },
        "ready": database["ready"] and ollama_reachable and model_available,
    }


@app.get("/config")
def get_config() -> dict:
    return {
        "model": settings.ollama_model,
        "embedding_model": settings.embedding_model,
        "retrieval_k": settings.retrieval_k,
    }


@app.post("/chat")
def chat(request: ChatRequest) -> dict:
    database = database_status()
    if not database["ready"]:
        raise HTTPException(
            status_code=503,
            detail=(
                "The campus document database is not ready. An administrator must "
                "add the supplied PDFs and run the ingestion script."
            ),
        )
    try:
        return answer_question(
            request.question,
            [message.model_dump() for message in request.history],
        )
    except RuntimeError as exc:
        message = str(exc)
        logger.warning("Chat request unavailable: %s", message)
        raise HTTPException(status_code=503, detail=message) from exc
    except Exception as exc:
        logger.exception("Chat request failed")
        raise HTTPException(
            status_code=500, detail="The assistant could not answer this question."
        ) from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host="127.0.0.1",
        port=int(os.environ.get("HAGENBERG_BACKEND_PORT", "8765")),
    )
