"""RAG + Image Generation sidecar — lightweight FastAPI service used by PicoClaw skills."""

from __future__ import annotations

import asyncio
import hashlib
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .chunker import CodeChunker
from .config import Settings
from .embedder import Embedder
from .store import VectorStore

settings = Settings()
embedder: Embedder | None = None
store: VectorStore | None = None
chunker: CodeChunker | None = None


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    global embedder, store, chunker
    embedder = Embedder(settings.embedding_model, settings.ollama_url, settings.cache_dir)
    store = VectorStore(settings.chroma_dir)
    chunker = CodeChunker(settings.chunk_size, settings.chunk_overlap)
    print(f"Sidecar started — workspace={settings.workspace_dir}, chunks={store.count()}")
    yield
    await embedder.close()


app = FastAPI(title="AI Agent Sidecar", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# --- Schemas ---

class IndexRequest(BaseModel):
    force: bool = False

class IndexResponse(BaseModel):
    chunks_indexed: int

class QueryRequest(BaseModel):
    question: str = Field(..., min_length=1)
    top_k: int = 5

class FileQueryRequest(BaseModel):
    file_path: str
    question: str
    top_k: int = 3

class QueryResult(BaseModel):
    file_path: str
    start_line: int
    end_line: int
    language: str
    content: str
    distance: float

class QueryResponse(BaseModel):
    results: list[QueryResult]

class ImageRequest(BaseModel):
    prompt: str = Field(..., min_length=1)
    width: int = 512
    height: int = 512
    steps: int = 30

class ImageResponse(BaseModel):
    path: str
    prompt: str


# --- RAG Endpoints ---

@app.post("/index", response_model=IndexResponse)
async def index_workspace(req: IndexRequest) -> IndexResponse:
    assert store and chunker and embedder
    root = Path(settings.workspace_dir)
    if not root.exists():
        return IndexResponse(chunks_indexed=0)

    if req.force:
        store.reset()

    chunks = chunker.chunk_workspace(root)
    batch_size = 50
    total = 0

    for i in range(0, len(chunks), batch_size):
        batch = chunks[i:i + batch_size]
        ids = [hashlib.sha256(f"{c.file_path}:{c.start_line}:{c.content[:80]}".encode()).hexdigest()[:16]
               for c in batch]
        docs = [c.content for c in batch]
        metas = [{k: str(v) for k, v in c.metadata.items()} for c in batch]
        embs = await embedder.embed_batch(docs)
        store.upsert(ids=ids, documents=docs, embeddings=embs, metadatas=metas)
        total += len(batch)

    return IndexResponse(chunks_indexed=total)


@app.post("/query", response_model=QueryResponse)
async def query(req: QueryRequest) -> QueryResponse:
    assert store and embedder
    emb = await embedder.embed(req.question)
    results = store.query(emb, top_k=req.top_k)
    return QueryResponse(results=[
        QueryResult(
            file_path=r.metadata.get("file_path", ""),
            start_line=int(r.metadata.get("start_line", 0)),
            end_line=int(r.metadata.get("end_line", 0)),
            language=r.metadata.get("language", ""),
            content=r.content,
            distance=r.distance,
        ) for r in results
    ])


@app.post("/query-file", response_model=QueryResponse)
async def query_file(req: FileQueryRequest) -> QueryResponse:
    assert store and embedder
    emb = await embedder.embed(req.question)
    results = store.query(emb, top_k=req.top_k, where={"file_path": req.file_path})
    return QueryResponse(results=[
        QueryResult(
            file_path=r.metadata.get("file_path", ""),
            start_line=int(r.metadata.get("start_line", 0)),
            end_line=int(r.metadata.get("end_line", 0)),
            language=r.metadata.get("language", ""),
            content=r.content,
            distance=r.distance,
        ) for r in results
    ])


@app.get("/index/status")
async def index_status() -> dict[str, int]:
    assert store
    return {"chunks": store.count()}


# --- Image Generation ---

_image_pipeline = None

def _get_pipeline():
    global _image_pipeline
    if _image_pipeline is None:
        import torch
        from diffusers import StableDiffusionPipeline
        dtype = torch.float32 if settings.image_device == "cpu" else torch.float16
        _image_pipeline = StableDiffusionPipeline.from_pretrained(settings.image_model, torch_dtype=dtype)
        _image_pipeline = _image_pipeline.to(settings.image_device)
        if settings.image_device == "cpu":
            _image_pipeline.enable_attention_slicing()
    return _image_pipeline


@app.post("/generate-image", response_model=ImageResponse)
async def generate_image(req: ImageRequest) -> ImageResponse:
    output_dir = Path(settings.image_output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    def _generate():
        pipe = _get_pipeline()
        result = pipe(prompt=req.prompt, width=req.width, height=req.height,
                      num_inference_steps=req.steps, guidance_scale=7.5)
        return result.images[0]

    image = await asyncio.to_thread(_generate)
    filename = f"{uuid.uuid4().hex[:12]}.png"
    path = output_dir / filename
    image.save(str(path))

    return ImageResponse(path=str(path), prompt=req.prompt)


@app.get("/health")
async def health() -> dict[str, Any]:
    assert store
    return {"status": "ok", "chunks": store.count()}
