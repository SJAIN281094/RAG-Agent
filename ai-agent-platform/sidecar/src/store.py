"""ChromaDB vector store."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import chromadb
from chromadb.config import Settings


@dataclass
class SearchResult:
    content: str
    metadata: dict[str, Any]
    distance: float
    id: str


class VectorStore:
    def __init__(self, persist_dir: str = "./chroma_db") -> None:
        self._client = chromadb.PersistentClient(
            path=persist_dir, settings=Settings(anonymized_telemetry=False),
        )
        self._collection = self._client.get_or_create_collection(
            name="codebase", metadata={"hnsw:space": "cosine"},
        )

    def upsert(self, ids: list[str], documents: list[str],
               embeddings: list[list[float]], metadatas: list[dict[str, Any]] | None = None) -> None:
        self._collection.upsert(ids=ids, documents=documents, embeddings=embeddings, metadatas=metadatas)

    def query(self, embedding: list[float], top_k: int = 5,
              where: dict[str, Any] | None = None) -> list[SearchResult]:
        kwargs: dict[str, Any] = {
            "query_embeddings": [embedding], "n_results": top_k,
            "include": ["documents", "metadatas", "distances"],
        }
        if where:
            kwargs["where"] = where
        r = self._collection.query(**kwargs)
        return [
            SearchResult(id=r["ids"][0][i], content=r["documents"][0][i],
                         metadata=r["metadatas"][0][i] if r["metadatas"] else {},
                         distance=r["distances"][0][i])
            for i in range(len(r["ids"][0]))
        ]

    def count(self) -> int:
        return self._collection.count()

    def reset(self) -> None:
        self._client.delete_collection("codebase")
        self._collection = self._client.get_or_create_collection(
            name="codebase", metadata={"hnsw:space": "cosine"},
        )
