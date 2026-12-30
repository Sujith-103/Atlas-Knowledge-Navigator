from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # Set in backend/.env (never committed, never exposed to frontend)
    database_url: str = ""
    # Optional direct (non-pooler) Neon URL recommended for DDL/migrations
    database_url_unpooled: str = ""
    ollama_base_url: str = "http://localhost:11434"
    ollama_llm_model: str = "qwen2.5:3b"
    ollama_embed_model: str = "nomic-embed-text"
    embedding_dim: int = 768
    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"
    api_key: str = ""
    max_upload_mb: int = 25
    max_zip_mb: int = 50
    max_zip_files: int = 25
    chunk_size: int = 900
    chunk_overlap: int = 150
    embed_batch_size: int = 16
    max_graph_chunks: int = 8

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def migration_database_url(self) -> str:
        return (self.database_url_unpooled or self.database_url).strip()


settings = Settings()
