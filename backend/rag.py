
"""Gemini PDF RAG service using ChromaDB."""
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

# Gemini embedding configuration
EMBEDDING_MODEL = os.getenv(
    "RAG_EMBEDDING_MODEL",
    "gemini-embedding-001"
).strip()

GOOGLE_API_KEY = (
    os.getenv("GOOGLE_API_KEY", "").strip()
    or os.getenv("GEMINI_API_KEY", "").strip()
)

# Use a NEW collection so old OpenAI vectors remain untouched.
COLLECTION_NAME = "power_house_knowledge_gemini"

CHUNK_SIZE = max(300, int(os.getenv("RAG_CHUNK_SIZE", "900")))
CHUNK_OVERLAP = max(
    0,
    min(int(os.getenv("RAG_CHUNK_OVERLAP", "150")), CHUNK_SIZE // 2)
)
DEFAULT_TOP_K = max(1, min(int(os.getenv("RAG_TOP_K", "4")), 8))
MIN_SIMILARITY = float(os.getenv("RAG_MIN_SIMILARITY", "0.15"))
MAX_PDF_PAGES = max(1, int(os.getenv("RAG_MAX_PDF_PAGES", "40")))


class RAGService:

    def __init__(self, persist_directory: Path):
        self.persist_directory = persist_directory
        self.persist_directory.mkdir(parents=True, exist_ok=True)

        self._client = None
        self._gemini_client = None
        self._collection = None
        self._lock = asyncio.Lock()

    # -------------------------------------------------
    # GEMINI CLIENT
    # -------------------------------------------------

    def _get_gemini_client(self):
        if self._gemini_client is not None:
            return self._gemini_client

        api_key = (
            os.getenv("GOOGLE_API_KEY", "").strip()
            or os.getenv("GEMINI_API_KEY", "").strip()
        )

        if not api_key:
            raise RuntimeError(
                "GOOGLE_API_KEY is not configured. "
                "Add your Gemini API key to the environment."
            )

        try:
            from google import genai

            self._gemini_client = genai.Client(api_key=api_key)
            return self._gemini_client

        except ImportError as exc:
            raise RuntimeError(
                "Google GenAI SDK is missing. "
                "Install google-genai."
            ) from exc

    # -------------------------------------------------
    # CHROMADB
    # -------------------------------------------------

    def _get_collection(self):
        if self._collection is not None:
            return self._collection

        try:
            import chromadb
        except ImportError as exc:
            raise RuntimeError(
                "ChromaDB is not installed. "
                "Run pip install -r requirements.txt"
            ) from exc

        self._client = chromadb.PersistentClient(
            path=str(self.persist_directory)
        )

        self._collection = self._client.get_or_create_collection(
            name=COLLECTION_NAME,
            configuration={"hnsw": {"space": "cosine"}},
            metadata={
                "description": "POWER HOUSE BENZ Gemini RAG knowledge",
                "embedding_model": EMBEDDING_MODEL,
            },
        )

        return self._collection

    # -------------------------------------------------
    # PDF EXTRACTION
    # -------------------------------------------------

    @staticmethod
    def _extract_pages(pdf_bytes: bytes) -> list[tuple[int, str]]:

        try:
            reader = PdfReader(BytesIO(pdf_bytes), strict=False)

        except Exception as exc:
            raise ValueError(
                "The uploaded file could not be read as a PDF."
            ) from exc

        if getattr(reader, "is_encrypted", False):
            try:
                reader.decrypt("")
            except Exception as exc:
                raise ValueError(
                    "Password-protected PDFs are not supported."
                ) from exc

        if len(reader.pages) > MAX_PDF_PAGES:
            raise ValueError(
                f"PDF is too long. Maximum allowed pages: {MAX_PDF_PAGES}."
            )

        pages = []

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
                "No selectable text was found in this PDF. "
                "Scanned image PDFs require OCR."
            )

        return pages

    # -------------------------------------------------
    # TEXT CHUNKING
    # -------------------------------------------------

    @staticmethod
    def _chunk_text(text: str) -> list[str]:

        text = re.sub(r"\s+", " ", text).strip()

        if not text:
            return []

        chunks = []
        start = 0
        text_length = len(text)

        while start < text_length:

            end = min(start + CHUNK_SIZE, text_length)

            if end < text_length:

                search_start = min(
                    end,
                    start + int(CHUNK_SIZE * 0.55)
                )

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

            next_start = max(
                start + 1,
                end - CHUNK_OVERLAP
            )

            next_space = text.find(
                " ",
                next_start,
                min(next_start + 40, text_length)
            )

            start = (
                next_space + 1
                if next_space != -1
                else next_start
            )

        return chunks

    # -------------------------------------------------
    # GEMINI EMBEDDINGS
    # -------------------------------------------------

    async def _create_embeddings(
        self,
        texts: list[str],
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> list[list[float]]:

        if not texts:
            return []

        client = self._get_gemini_client()

        from google.genai import types

        vectors = []

        # Keep batches moderate for API reliability.
        batch_size = 32

        for offset in range(0, len(texts), batch_size):

            batch = texts[offset:offset + batch_size]

            def generate_batch():
                return client.models.embed_content(
                    model=EMBEDDING_MODEL,
                    contents=batch,
                    config=types.EmbedContentConfig(
                        task_type=task_type
                    ),
                )

            response = await asyncio.to_thread(generate_batch)

            if not response.embeddings:
                raise RuntimeError(
                    "Gemini returned an empty embedding response."
                )

            if len(response.embeddings) != len(batch):
                raise RuntimeError(
                    "Gemini returned an incomplete embedding batch."
                )

            for item in response.embeddings:
                if not item.values:
                    raise RuntimeError(
                        "Gemini returned an invalid embedding vector."
                    )

                vectors.append(list(item.values))

        if len(vectors) != len(texts):
            raise RuntimeError(
                "Embedding count does not match document count."
            )

        return vectors

    # -------------------------------------------------
    # PDF INGESTION
    # -------------------------------------------------

    async def ingest_pdf_bytes(
        self,
        pdf_bytes: bytes,
        source_name: str,
        replace_existing: bool = True,
    ) -> dict[str, Any]:

        if len(pdf_bytes) > 10 * 1024 * 1024:
            raise ValueError(
                "PDF is too large. Maximum upload size is 10 MB."
            )

        if not pdf_bytes.startswith(b"%PDF"):
            raise ValueError(
                "The uploaded file does not have a valid PDF signature."
            )

        source_hash = hashlib.sha256(
            pdf_bytes
        ).hexdigest()[:24]

        pages = self._extract_pages(pdf_bytes)

        documents = []
        metadatas = []
        ids = []

        for page_number, page_text in pages:

            page_chunks = self._chunk_text(page_text)

            for chunk_index, chunk in enumerate(
                page_chunks,
                start=1
            ):

                documents.append(chunk)

                metadatas.append({
                    "source": source_name[:180],
                    "page": int(page_number),
                    "chunk_index": int(chunk_index),
                    "chunk_size": int(CHUNK_SIZE),
                    "source_hash": source_hash,
                })

                digest = hashlib.sha256(
                    f"{source_name}|{page_number}|{chunk_index}|{chunk}".encode(
                        "utf-8"
                    )
                ).hexdigest()

                ids.append(digest)

        if not documents:
            raise ValueError(
                "The PDF did not contain any text chunks to index."
            )

        # Generate Gemini document embeddings.
        embeddings = await self._create_embeddings(
            documents,
            task_type="RETRIEVAL_DOCUMENT",
        )

        collection = self._get_collection()

        async with self._lock:

            if replace_existing:
                try:
                    old = collection.get(
                        where={"source": source_name}
                    )

                    old_ids = old.get("ids", [])

                    if old_ids:
                        collection.delete(ids=old_ids)

                except Exception:
                    logger.exception(
                        "Could not remove old chunks for %s",
                        source_name,
                    )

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
            "collection": COLLECTION_NAME,
        }

    # -------------------------------------------------
    # AUTOMATIC SAMPLE PDF INDEXING
    # -------------------------------------------------

    async def ensure_sample_indexed(
        self,
        pdf_path: Path,
    ) -> dict[str, Any] | None:

        if not pdf_path.exists():
            logger.warning(
                "Sample PDF was not found: %s",
                pdf_path,
            )
            return None

        source_name = pdf_path.name
        collection = self._get_collection()

        pdf_bytes = pdf_path.read_bytes()

        current_hash = hashlib.sha256(
            pdf_bytes
        ).hexdigest()[:24]

        try:
            existing = collection.get(
                where={"source": source_name},
                limit=1,
            )

            existing_ids = existing.get("ids", [])
            existing_metadata = existing.get("metadatas", [])

            if (
                existing_ids
                and existing_metadata
                and existing_metadata[0].get("source_hash") == current_hash
            ):
                return {
                    "source": source_name,
                    "already_indexed": True,
                    "chunks_created": 0,
                }

        except Exception:
            logger.exception(
                "Could not check sample PDF indexing status."
            )

        return await self.ingest_pdf_bytes(
            pdf_bytes,
            source_name,
            replace_existing=True,
        )

    # -------------------------------------------------
    # RAG SEARCH
    # -------------------------------------------------

    async def search(
        self,
        query: str,
        top_k: int = DEFAULT_TOP_K,
    ) -> list[dict[str, Any]]:

        query = query.strip()

        if not query:
            return []

        collection = self._get_collection()

        total = collection.count()

        if total < 1:
            return []

        # Query embedding uses RETRIEVAL_QUERY.
        query_vectors = await self._create_embeddings(
            [query],
            task_type="RETRIEVAL_QUERY",
        )

        result = collection.query(
            query_embeddings=query_vectors,
            n_results=min(max(1, top_k), total),
            include=[
                "documents",
                "metadatas",
                "distances",
            ],
        )

        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]

        matches = []

        for document, metadata, distance in zip(
            docs,
            metas,
            distances,
        ):

            similarity = 1.0 - float(distance)

            if similarity < MIN_SIMILARITY:
                continue

            meta = metadata or {}

            matches.append({
                "text": document,
                "source": meta.get("source", "Unknown PDF"),
                "page": int(meta.get("page", 0)),
                "chunk_index": int(meta.get("chunk_index", 0)),
                "similarity": round(similarity, 4),
            })

        return matches

    # -------------------------------------------------
    # RAG STATUS
    # -------------------------------------------------

    def status(self) -> dict[str, Any]:

        try:
            collection = self._get_collection()

            total_chunks = collection.count()

            all_meta = (
                collection.get(include=["metadatas"])
                if total_chunks
                else {"metadatas": []}
            )

            source_names = sorted({
                item.get("source", "Unknown PDF")
                for item in (all_meta.get("metadatas") or [])
            })

            return {
                "status": "ready" if total_chunks else "empty",
                "vector_database": "ChromaDB",
                "collection": COLLECTION_NAME,
                "total_chunks": total_chunks,
                "sources": source_names,
                "embedding_model": EMBEDDING_MODEL,
                "chunk_size_characters": CHUNK_SIZE,
                "chunk_overlap_characters": CHUNK_OVERLAP,
            }

        except Exception as exc:

            logger.exception(
                "RAG status could not be read."
            )

            return {
                "status": "unavailable",
                "vector_database": "ChromaDB",
                "collection": COLLECTION_NAME,
                "total_chunks": 0,
                "sources": [],
                "embedding_model": EMBEDDING_MODEL,
                "error": str(exc)[:240],
            }
