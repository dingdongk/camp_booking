"""Environment configuration for the backend tool catalog, loaded on first use."""

import os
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
