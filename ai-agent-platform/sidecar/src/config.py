"""Sidecar configuration."""

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    ollama_url: str = "http://localhost:11434"
    embedding_model: str = "nomic-embed-text"
    workspace_dir: str = "./workspace"
    chroma_dir: str = "./chroma_db"
    cache_dir: str = "./embeddings_cache"
    chunk_size: int = 1500
    chunk_overlap: int = 200
    top_k: int = 5
    host: str = "0.0.0.0"
    port: int = 8100
    image_model: str = "stabilityai/stable-diffusion-2-1"
    image_device: str = "cpu"
    image_output_dir: str = "./generated_images"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}
