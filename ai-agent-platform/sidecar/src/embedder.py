"""Embedding generator via Ollama with disk cache."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import httpx


class Embedder:
    def __init__(self, model: str, ollama_url: str, cache_dir: str | None = None) -> None:
        self.model = model
        self._client = httpx.AsyncClient(base_url=ollama_url, timeout=60.0)
        self._cache = Path(cache_dir) if cache_dir else None
        if self._cache:
            self._cache.mkdir(parents=True, exist_ok=True)

    async def embed_batch(self, texts: list[str]) -> list[list[float]]:
        results: list[list[float]] = []
        to_fetch: list[tuple[int, str]] = []

        for i, text in enumerate(texts):
            cached = self._get(text)
            if cached is not None:
                results.append(cached)
            else:
                results.append([])
                to_fetch.append((i, text))

        if to_fetch:
            resp = await self._client.post(
                "/api/embed", json={"model": self.model, "input": [t for _, t in to_fetch]}
            )
            resp.raise_for_status()
            embeddings = resp.json()["embeddings"]
            for (idx, text), emb in zip(to_fetch, embeddings):
                results[idx] = emb
                self._set(text, emb)

        return results

    async def embed(self, text: str) -> list[float]:
        return (await self.embed_batch([text]))[0]

    def _key(self, text: str) -> str:
        return hashlib.sha256(f"{self.model}:{text}".encode()).hexdigest()

    def _get(self, text: str) -> list[float] | None:
        if not self._cache:
            return None
        p = self._cache / f"{self._key(text)}.json"
        return json.loads(p.read_text()) if p.exists() else None

    def _set(self, text: str, emb: list[float]) -> None:
        if self._cache:
            (self._cache / f"{self._key(text)}.json").write_text(json.dumps(emb))

    async def close(self) -> None:
        await self._client.aclose()
