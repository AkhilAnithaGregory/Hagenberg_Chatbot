from pathlib import Path
from types import SimpleNamespace

from langchain_core.documents import Document

from ingest import load_pdf_documents, split_documents


def test_load_pdf_documents_warns_and_skips_unreadable_pdf(tmp_path: Path, caplog):
    (tmp_path / "not-a-pdf.pdf").write_text("not a real PDF")
    assert load_pdf_documents(tmp_path) == []
    assert "Could not parse PDF" in caplog.text


def test_missing_pdf_directory_returns_no_documents(tmp_path: Path):
    assert load_pdf_documents(tmp_path / "missing") == []


def test_empty_pdf_is_skipped(tmp_path: Path, caplog):
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    with (tmp_path / "empty.PDF").open("wb") as file:
        writer.write(file)
    assert load_pdf_documents(tmp_path) == []
    assert "no extractable text" in caplog.text


def test_split_documents_preserves_source_metadata(monkeypatch):
    import ingest

    monkeypatch.setattr(
        ingest,
        "settings",
        SimpleNamespace(chunk_size=20, chunk_overlap=5),
    )
    document = Document(
        page_content="This campus IT document contains enough text to create multiple chunks.",
        metadata={"filename": "wifi.pdf", "page": 3},
    )
    chunks = split_documents([document])
    assert len(chunks) > 1
    assert all(chunk.metadata["filename"] == "wifi.pdf" for chunk in chunks)
    assert all(chunk.metadata["page"] == 3 for chunk in chunks)


def test_database_creation_and_retrieval(monkeypatch, tmp_path: Path):
    import ingest
    import rag

    class FakeEmbeddings:
        @staticmethod
        def _vector(text: str):
            lowered = text.lower()
            return [
                float("wifi" in lowered),
                float("printer" in lowered),
                float(len(lowered) % 7) / 7,
            ]

        def embed_documents(self, texts):
            return [self._vector(text) for text in texts]

        def embed_query(self, text):
            return self._vector(text)

    source_docs = [
        Document(
            page_content="Campus wifi connection instructions.",
            metadata={"filename": "wifi.pdf", "page": 2},
        ),
        Document(
            page_content="Campus printer instructions.",
            metadata={"filename": "printer.pdf", "page": 1},
        ),
    ]
    monkeypatch.setattr(ingest, "load_pdf_documents", lambda directory: source_docs)
    monkeypatch.setattr(
        ingest,
        "settings",
        SimpleNamespace(chunk_size=800, chunk_overlap=150, chroma_dir=tmp_path / "db"),
    )
    monkeypatch.setattr(ingest, "get_embeddings", FakeEmbeddings)
    assert ingest.ingest_pdfs(persist_directory=tmp_path / "db") > 0

    monkeypatch.setattr(
        rag,
        "settings",
        SimpleNamespace(chroma_dir=tmp_path / "db", retrieval_k=2, embedding_model="fake"),
    )
    monkeypatch.setattr(rag, "get_embeddings", FakeEmbeddings)
    rag.get_vectorstore.cache_clear()
    assert rag.database_status()["ready"] is True
    results = rag.retrieve_documents("How do I connect to wifi?")
    assert results
    assert results[0].metadata["filename"] == "wifi.pdf"
