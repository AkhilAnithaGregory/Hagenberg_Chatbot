import logging
from functools import lru_cache
from typing import Any

import httpx
from langchain_chroma import Chroma
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_core.documents import Document

from config import settings

logger = logging.getLogger(__name__)
COLLECTION_NAME = "hagenberg_it_documents"
SYSTEM_PROMPT = (
    "You are the Hagenberg Campus IT Assistant. Answer questions using only the "
    "supplied context from the official campus IT documents. If the documents do "
    "not contain enough information, clearly say that you could not find a reliable "
    "answer in the available documents. Never invent policies, URLs, contact details, "
    "procedures, or technical instructions. Include the relevant source filename and "
    "page number whenever available. You may explain retrieved information in simpler "
    "language, but do not change its meaning."
)
NO_ANSWER = (
    "I could not find a reliable answer in the available campus IT documents."
)


@lru_cache(maxsize=1)
def get_embeddings() -> HuggingFaceEmbeddings:
    return HuggingFaceEmbeddings(
        model_name=settings.embedding_model,
        model_kwargs={"device": "cpu"},
        encode_kwargs={"normalize_embeddings": True},
    )


def database_status() -> dict[str, Any]:
    if not settings.chroma_dir.is_dir():
        return {"ready": False, "documents": 0, "error": "Vector database not found"}
    try:
        from chromadb import PersistentClient

        client = PersistentClient(path=str(settings.chroma_dir))
        collection = client.get_collection(COLLECTION_NAME)
        count = collection.count()
        if count == 0:
            return {"ready": False, "documents": 0, "error": "Vector database is empty"}
        return {"ready": True, "documents": count, "error": None}
    except Exception as exc:
        logger.warning("Vector database is unavailable: %s", exc)
        return {"ready": False, "documents": 0, "error": "Vector database is unavailable"}


@lru_cache(maxsize=1)
def get_vectorstore() -> Chroma:
    status = database_status()
    if not status["ready"]:
        raise RuntimeError(status["error"])
    return Chroma(
        collection_name=COLLECTION_NAME,
        persist_directory=str(settings.chroma_dir),
        embedding_function=get_embeddings(),
    )


def retrieve_documents(question: str, k: int | None = None) -> list[Document]:
    return get_vectorstore().similarity_search(question, k=k or settings.retrieval_k)


def _source_details(document: Document) -> dict[str, Any]:
    source = str(document.metadata.get("source", "Unknown document"))
    filename = str(document.metadata.get("filename") or source.rsplit("/", 1)[-1])
    page = document.metadata.get("page")
    return {"filename": filename, "page": page if isinstance(page, int) else None}


def _format_context(documents: list[Document]) -> str:
    entries = []
    for document in documents:
        source = _source_details(document)
        page_label = f", page {source['page']}" if source["page"] is not None else ""
        entries.append(
            f"[Source: {source['filename']}{page_label}]\n{document.page_content}"
        )
    return "\n\n---\n\n".join(entries)


def _ollama_chat(messages: list[dict[str, str]]) -> str:
    try:
        response = httpx.post(
            f"{settings.ollama_host}/api/chat",
            json={
                "model": settings.ollama_model,
                "messages": messages,
                "stream": False,
            },
            timeout=settings.request_timeout,
        )
    except httpx.TimeoutException as exc:
        raise RuntimeError("Ollama took too long to respond. Please try again.") from exc
    except httpx.HTTPError as exc:
        raise RuntimeError("Could not connect to Ollama. Check that it is running.") from exc
    if response.status_code == 404:
        raise RuntimeError(
            f"The configured Ollama model '{settings.ollama_model}' is not installed."
        )
    if response.is_error:
        logger.error("Ollama returned HTTP %s", response.status_code)
        raise RuntimeError("Ollama could not generate a response.")
    try:
        content = response.json()["message"]["content"]
    except (ValueError, KeyError, TypeError) as exc:
        raise RuntimeError("Ollama returned an invalid response.") from exc
    if not isinstance(content, str) or not content.strip():
        raise RuntimeError("Ollama returned an empty response.")
    return content.strip()


def answer_question(
    question: str, history: list[dict[str, str]] | None = None
) -> dict[str, Any]:
    previous_question = next(
        (
            message["content"]
            for message in reversed(history or [])
            if message.get("role") == "user" and message.get("content")
        ),
        "",
    )
    retrieval_query = f"{previous_question[-1000:]}\n{question}" if previous_question else question
    documents = retrieve_documents(retrieval_query)
    if not documents:
        return {"answer": NO_ANSWER, "sources": []}

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]
    for entry in (history or [])[-8:]:
        if entry.get("role") in {"user", "assistant"} and entry.get("content"):
            messages.append(
                {"role": entry["role"], "content": entry["content"][:4000]}
            )
    messages.append(
        {
            "role": "user",
            "content": (
                "Use the following retrieved document excerpts as the only factual "
                "source for your answer. If they do not answer the question, say so.\n\n"
                "Do not fill gaps with general knowledge. Give platform-specific "
                "steps, URLs, usernames, and contact details only when they are "
                "explicitly stated in these excerpts. Cite substantive instructions "
                "inline as [filename, page], and cite only pages shown below.\n\n"
                f"Retrieved context:\n{_format_context(documents)}\n\n"
                f"Question: {question}"
            ),
        }
    )

    seen: set[tuple[str, int | None]] = set()
    sources = []
    for document in documents:
        source = _source_details(document)
        key = (source["filename"], source["page"])
        if key not in seen:
            seen.add(key)
            sources.append(source)
    return {"answer": _ollama_chat(messages), "sources": sources}
