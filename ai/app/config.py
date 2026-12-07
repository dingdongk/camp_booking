"""Environment configuration for the backend tool catalog, loaded on first use."""

import os
import re
from dataclasses import dataclass

import httpx


@dataclass(frozen=True)
class ToolConfig:
    backend_url: str
    api_token: str


def get_tool_config() -> ToolConfig:
    """Read tool credentials at call time without exposing their values in errors."""
    backend_url = os.getenv("BACKEND_URL", "").strip()
    api_token = os.getenv("TOOL_API_TOKEN", "").strip()
    missing = [
        name
        for name, value in (("BACKEND_URL", backend_url), ("TOOL_API_TOKEN", api_token))
        if not value
    ]
    if missing:
        raise ValueError(f"Missing tool configuration: {', '.join(missing)}.")
    try:
        url = httpx.URL(backend_url)
    except httpx.InvalidURL:
        raise ValueError("BACKEND_URL must be an HTTP(S) origin URL.") from None
    if (
        url.scheme not in ("http", "https")
        or not url.host
        or url.userinfo
        or url.path not in ("", "/")
        or url.query
        or url.fragment
    ):
        raise ValueError("BACKEND_URL must be an HTTP(S) origin URL.")
    if not api_token.isascii() or any(ord(char) < 32 or ord(char) == 127 for char in api_token):
        raise ValueError("TOOL_API_TOKEN must be a valid bearer token.")
    return ToolConfig(backend_url.rstrip("/"), api_token)


@dataclass(frozen=True)
class VertexConfig:
    project: str
    location: str
    collection_id: str
    vector_field: str = "embedding"
    embedding_model: str = "text-embedding-005"
    dimensions: int = 768

    @property
    def collection(self) -> str:
        return f"projects/{self.project}/locations/{self.location}/collections/{self.collection_id}"


def get_vertex_config() -> VertexConfig:
    """Load collection settings only when a chunk is actually about to be indexed."""
    names = ("GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION", "AGENT_RETRIEVAL_COLLECTION_ID")
    values = [os.getenv(name, "").strip() for name in names]
    missing = [name for name, value in zip(names, values) if not value]
    if missing:
        raise ValueError(f"Missing Vertex search configuration: {', '.join(missing)}.")
    if any(not re.fullmatch(r"[a-zA-Z0-9_-]+", value) for value in values):
        raise ValueError("Vertex search resource identifiers contain invalid characters.")
    return VertexConfig(*values)


def get_ai_service_token() -> str:
    """Shared backend-to-AI secret; an empty value leaves indexing inaccessible."""
    return os.getenv("AI_SERVICE_TOKEN", "")


@dataclass(frozen=True)
class RankingConfig:
    project: str
    location: str = "global"
    ranking_config_id: str = "default_ranking_config"
    model: str = "semantic-ranker-512@latest"

    @property
    def ranking_config(self) -> str:
        return f"projects/{self.project}/locations/{self.location}/rankingConfigs/{self.ranking_config_id}"


def get_ranking_config() -> RankingConfig:
    """Vertex AI Ranking API config; location defaults to 'global' and may differ from the
    embedding/collection location (WP23: region is configured per-service, not shared blindly)."""
    project = os.getenv("GOOGLE_CLOUD_PROJECT", "").strip()
    if not project:
        raise ValueError("Missing Vertex search configuration: GOOGLE_CLOUD_PROJECT.")
    location = os.getenv("RANKING_LOCATION", "global").strip() or "global"
    config_id = os.getenv("RANKING_CONFIG_ID", "default_ranking_config").strip() or "default_ranking_config"
    if any(not re.fullmatch(r"[a-zA-Z0-9_-]+", value) for value in (project, location, config_id)):
        raise ValueError("Ranking resource identifiers contain invalid characters.")
    return RankingConfig(project, location, config_id)


@dataclass(frozen=True)
class GeminiConfig:
    model: str
    location: str


def get_gemini_config() -> GeminiConfig:
    """ADK agent model config. GEMINI_MODEL has no default - WP23 requires it be chosen and
    verified at implementation time, not assumed from whatever env happens to exist."""
    model = os.getenv("GEMINI_MODEL", "").strip()
    if not model:
        raise ValueError("Missing Gemini configuration: GEMINI_MODEL.")
    location = os.getenv("GEMINI_LOCATION", "").strip() or os.getenv("GOOGLE_CLOUD_LOCATION", "").strip()
    if not location:
        raise ValueError("Missing Gemini configuration: GEMINI_LOCATION or GOOGLE_CLOUD_LOCATION.")
    return GeminiConfig(model, location)
