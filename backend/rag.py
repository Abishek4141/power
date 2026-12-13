"""Small PDF -> chunks -> OpenAI embeddings -> ChromaDB RAG service."""
from __future__ import annotations

import asyncio
import hashlib
import logging
import os
import re
from io import BytesIO
from pathlib import Path
from typing import Any

from pypdf import PdfReader

logger = logging.getLogger("power_house.rag")

EMBEDDING_MODEL = os.getenv("RAG_EMBEDDING_MODEL", "text-embedding-3-small").strip()
CHUNK_SIZE = max(300, int(os.getenv("RAG_CHUNK_SIZE", "900")))
CHUNK_OVERLAP = max(0, min(int(os.getenv("RAG_CHUNK_OVERLAP", "150")), CHUNK_SIZE // 2))
DEFAULT_TOP_K = max(1, min(int(os.getenv("RAG_TOP_K", "4")), 8))
MIN_SIMILARITY = float(os.getenv("RAG_MIN_SIMILARITY", "0.15"))
MAX_PDF_PAGES = max(1, int(os.getenv("RAG_MAX_PDF_PAGES", "40")))


class RAGService:
    def __init__(self, persist_directory: Path):
        self.persist_directory = persist_directory
        self.persist_directory.mkdir(parents=True, exist_ok=True)
        self._client = None
        self._collection = None
        self._lock = asyncio.Lock()

    def _get_collection(self):
        if self._collection is not None:
            return self._collection
        try:
            import chromadb
        except ImportError as exc:  # pragma: no cover - installation error path
            raise RuntimeError(
                "ChromaDB is not installed. Run: pip install -r requirements.txt"
            ) from exc

        self._client = chromadb.PersistentClient(path=str(self.persist_directory))
        self._collection = self._client.get_or_create_collection(
            name="power_house_knowledge",
            configuration={"hnsw": {"space": "cosine"}},
            metadata={"description": "POWER HOUSE BENZ PDF knowledge chunks"},
        )
        return self._collection

    @staticmethod
    def _extract_pages(pdf_bytes: bytes) -> list[tuple[int, str]]:
        try:
            reader = PdfReader(BytesIO(pdf_bytes), strict=False)
        except Exception as exc:
            raise ValueError("The uploaded file could not be read as a PDF.") from exc

        if getattr(reader, "is_encrypted", False):
            try:
                reader.decrypt("")
            except Exception as exc:
                raise ValueError("Password-protected PDFs are not supported.") from exc

        if len(reader.pages) > MAX_PDF_PAGES:
            raise ValueError(f"PDF is too long. Maximum allowed pages: {MAX_PDF_PAGES}.")

        pages: list[tuple[int, str]] = []
        for page_number, page in enumerate(reader.pages, start=1):
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            text = text.replace("\x00", " ")
            text = re.sub(r"[ \t]+", " ", text)
            text = re.sub(r"\n{3,}", "\n\n", text).strip()
            if text:
                pages.append((page_number, text))

        if not pages:
            raise ValueError(
                "No selectable text was found in this PDF. It may be a scanned image PDF; OCR is not enabled in this demo."
            )
        return pages

    @staticmethod
    def _chunk_text(text: str) -> list[str]:
        """Split page text into overlapping character windows, preferring sentence boundaries."""
        text = re.sub(r"\s+", " ", text).strip()
        if not text:
            return []
        chunks: list[str] = []
        start = 0
        text_length = len(text)
        while start < text_length:
            end = min(start + CHUNK_SIZE, text_length)
            if end < text_length:
                search_start = min(end, start + int(CHUNK_SIZE * 0.55))
                candidates = [
                    text.rfind(". ", search_start, end),
                    text.rfind("? ", search_start, end),
                    text.rfind("! ", search_start, end),
                    text.rfind("; ", search_start, end),
                    text.rfind(" ", search_start, end),
                ]
                boundary = max(candidates)
                if boundary > start:
                    end = boundary + 1
            chunk = text[start:end].strip()
            if chunk:
                chunks.append(chunk)
            if end >= text_length:
                break
            next_start = max(start + 1, end - CHUNK_OVERLAP)
            # Start on a word boundary without losing the overlap window.
            next_space = text.find(" ", next_start, min(next_start + 40, text_length))
            start = next_space + 1 if next_space != -1 else next_start
        return chunks

    async def _create_embeddings(self, texts: list[str], openai_client) -> list[list[float]]:
        vectors: list[list[float] | None] = [None] * len(texts)
        batch_size = 64
        for offset in range(0, len(texts), batch_size):
            batch = texts[offset : offset + batch_size]
            response = await openai_client.embeddings.create(
                model=EMBEDDING_MODEL,
                input=batch,
                encoding_format="float",
            )
            for item in response.data:
                vectors[offset + item.index] = item.embedding
        if any(vector is None for vector in vectors):
            raise RuntimeError("The embeddings API returned an incomplete batch.")
        return [vector for vector in vectors if vector is not None]

    async def ingest_pdf_bytes(
        self,
        pdf_bytes: bytes,
        source_name: str,
        openai_client,
        replace_existing: bool = True,
    ) -> dict[str, Any]:
        if len(pdf_bytes) > 10 * 1024 * 1024:
            raise ValueError("PDF is too large. Maximum upload size is 10 MB.")
        if not pdf_bytes.startswith(b"%PDF"):
            raise ValueError("The uploaded file does not have a valid PDF signature.")

        source_hash = hashlib.sha256(pdf_bytes).hexdigest()[:24]
        pages = self._extract_pages(pdf_bytes)
        documents: list[str] = []
        metadatas: list[dict[str, Any]] = []
        ids: list[str] = []
        for page_number, page_text in pages:
            page_chunks = self._chunk_text(page_text)
            for chunk_index, chunk in enumerate(page_chunks, start=1):
                documents.append(chunk)
                metadatas.append(
                    {
                        "source": source_name[:180],
                        "page": int(page_number),
                        "chunk_index": int(chunk_index),
                        "chunk_size": int(CHUNK_SIZE),
                        "source_hash": source_hash,
                    }
                )
                digest = hashlib.sha256(
                    f"{source_name}|{page_number}|{chunk_index}|{chunk}".encode("utf-8")
                ).hexdigest()
                ids.append(digest)

        if not documents:
            raise ValueError("The PDF did not contain any text chunks to index.")

        embeddings = await self._create_embeddings(documents, openai_client)
        collection = self._get_collection()

        async with self._lock:
            if replace_existing:
                try:
                    old = collection.get(where={"source": source_name})
                    old_ids = old.get("ids", [])
                    if old_ids:
                        collection.delete(ids=old_ids)
                except Exception:
                    logger.exception("Could not remove older chunks for source %s", source_name)
            collection.upsert(
                ids=ids,
                documents=documents,
                metadatas=metadatas,
                embeddings=embeddings,
            )

        return {
            "source": source_name,
            "pages_extracted": len(pages),
            "chunks_created": len(documents),
            "chunk_size_characters": CHUNK_SIZE,
            "chunk_overlap_characters": CHUNK_OVERLAP,
            "embedding_model": EMBEDDING_MODEL,
            "vector_database": "ChromaDB",
        }

    async def ensure_sample_indexed(self, pdf_path: Path, openai_client) -> dict[str, Any] | None:
        if not pdf_path.exists():
            logger.warning("Bundled RAG sample PDF was not found: %s", pdf_path)
            return None
        source_name = pdf_path.name
        collection = self._get_collection()
        pdf_bytes = pdf_path.read_bytes()
        current_hash = hashlib.sha256(pdf_bytes).hexdigest()[:24]
        try:
            existing = collection.get(where={"source": source_name}, limit=1)
            existing_ids = existing.get("ids", [])
            existing_metadata = existing.get("metadatas", [])
            if existing_ids and existing_metadata and existing_metadata[0].get("source_hash") == current_hash:
                return {"source": source_name, "already_indexed": True, "chunks_created": 0}
        except Exception:
            logger.exception("Could not check whether the sample PDF is indexed")
        return await self.ingest_pdf_bytes(pdf_bytes, source_name, openai_client, replace_existing=True)

    async def search(self, query: str, openai_client, top_k: int = DEFAULT_TOP_K) -> list[dict[str, Any]]:
        collection = self._get_collection()
        total = collection.count()
        if total < 1:
            return []
        query_vector = await self._create_embeddings([query], openai_client)
        result = collection.query(
            query_embeddings=query_vector,
            n_results=min(max(1, top_k), total),
            include=["documents", "metadatas", "distances"],
        )
        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]
        matches: list[dict[str, Any]] = []
        for document, metadata, distance in zip(docs, metas, distances):
            similarity = 1.0 - float(distance)
            if similarity < MIN_SIMILARITY:
                continue
            meta = metadata or {}
            matches.append(
                {
                    "text": document,
                    "source": meta.get("source", "Unknown PDF"),
                    "page": int(meta.get("page", 0)),
                    "chunk_index": int(meta.get("chunk_index", 0)),
                    "similarity": round(similarity, 4),
                }
            )
        return matches

    def status(self) -> dict[str, Any]:
        try:
            collection = self._get_collection()
            total_chunks = collection.count()
            all_meta = collection.get(include=["metadatas"]) if total_chunks else {"metadatas": []}
            source_names = sorted(
                {item.get("source", "Unknown PDF") for item in (all_meta.get("metadatas") or [])}
            )
            return {
                "status": "ready" if total_chunks else "empty",
                "vector_database": "ChromaDB",
                "collection": "power_house_knowledge",
                "total_chunks": total_chunks,
                "sources": source_names,
                "embedding_model": EMBEDDING_MODEL,
                "chunk_size_characters": CHUNK_SIZE,
                "chunk_overlap_characters": CHUNK_OVERLAP,
            }
        except Exception as exc:
            logger.exception("RAG status could not be read")
            return {
                "status": "unavailable",
                "vector_database": "ChromaDB",
                "total_chunks": 0,
                "sources": [],
                "error": str(exc)[:240],
            }
