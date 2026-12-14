import logging
import sys
from pathlib import Path

from langchain_chroma import Chroma
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter

from config import settings
from rag import COLLECTION_NAME, get_embeddings

logger = logging.getLogger(__name__)


def load_pdf_documents(pdf_dir: Path | None = None):
    directory = pdf_dir or settings.pdf_dir
    if not directory.is_dir():
        logger.warning("PDF directory does not exist: %s", directory)
        return []
    pdf_paths = sorted(
        path for path in directory.rglob("*") if path.is_file() and path.suffix.lower() == ".pdf"
    )
    if not pdf_paths:
        logger.warning("No PDF files found in %s", directory)
        return []

    documents = []
    for pdf_path in pdf_paths:
        try:
            pages = PyPDFLoader(str(pdf_path)).load()
            nonempty_pages = 0
            for page in pages:
                page.page_content = page.page_content.strip()
                if not page.page_content:
                    continue
                nonempty_pages += 1
                page_number = page.metadata.get("page")
                page.metadata.update(
                    {
                        "source": str(pdf_path.resolve()),
                        "filename": pdf_path.name,
                        "page": page_number + 1
                        if isinstance(page_number, int)
                        else None,
                    }
                )
                documents.append(page)
            if nonempty_pages == 0:
                logger.warning("PDF contains no extractable text: %s", pdf_path)
        except Exception as exc:
            logger.warning("Could not parse PDF %s; skipping it: %s", pdf_path, exc)
    return documents


def split_documents(documents):
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
        add_start_index=True,
    )
    return splitter.split_documents(documents)


def ingest_pdfs(
    pdf_dir: Path | None = None, persist_directory: Path | None = None
) -> int:
    target_dir = persist_directory or settings.chroma_dir
    documents = load_pdf_documents(pdf_dir)
    if not documents:
        raise RuntimeError(
            f"No readable PDF pages found in {pdf_dir or settings.pdf_dir}; "
            "the vector database was not changed."
        )
    chunks = split_documents(documents)
    if not chunks:
        raise RuntimeError("PDFs contained no text chunks; the vector database was not changed.")

    target_dir.mkdir(parents=True, exist_ok=True)
    store = Chroma(
        collection_name=COLLECTION_NAME,
        persist_directory=str(target_dir),
        embedding_function=get_embeddings(),
    )
    store.reset_collection()
    store.add_documents(chunks)
    logger.info(
        "Indexed %s text chunks from %s readable PDF pages into %s",
        len(chunks),
        len(documents),
        target_dir,
    )
    return len(chunks)


def main() -> int:
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    try:
        ingest_pdfs()
    except Exception:
        logger.exception("PDF ingestion failed")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
