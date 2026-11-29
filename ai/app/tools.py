"""Read-only backend catalog functions and their Google ADK tool registry."""

from typing import Any
import time
from urllib.parse import quote

import httpx
from google.adk.tools import FunctionTool

from app.config import get_tool_config
from app.logging_config import log, request_id, request_id_context


# Created lazily so importing tools does not require environment configuration.
_client: httpx.AsyncClient | None = None


def _get_client() -> httpx.AsyncClient:
    global _client
    if _client is None or _client.is_closed:
        config = get_tool_config()
        _client = httpx.AsyncClient(
            base_url=config.backend_url,
            headers={"Authorization": f"Bearer {config.api_token}"},
            timeout=10.0,
            follow_redirects=False,
        )
    return _client


async def _get(
    path: str,
    expected_type: type,
    params: dict[str, str | int] | None = None,
) -> Any:
    # Context is task-local; never mutate the shared client's correlation headers.
    current_id = request_id_context.get() or request_id()
    token = request_id_context.set(current_id)
    tool_name = "search_campsites" if path.endswith("search-campsites") else (
        "get_availability" if path.endswith("availability") else "get_campsite"
    )
    fields = {"requestId": current_id, "tool": tool_name, "method": "GET", "path": path}
    started = time.perf_counter()
    log("info", "tool.started", **fields)
    outcome: dict[str, Any] = {}
    try:
        result = await _get_response(path, expected_type, params, outcome)
        if isinstance(result, dict) and "error" in result:
            log("error" if outcome.get("status", 0) >= 500 else "warn", "tool.failed", **fields, **outcome,
                durationMs=round((time.perf_counter() - started) * 1000, 2))
        else:
            log("info", "tool.completed", **fields, **outcome,
                durationMs=round((time.perf_counter() - started) * 1000, 2))
        return result
    finally:
        request_id_context.reset(token)


async def _get_response(path, expected_type, params, outcome):
    try:
        client = _get_client()
    except ValueError as exc:
        outcome["errorCode"] = "configuration_error"
        return {"error": str(exc)}
    try:
        response = await client.get(path, params=params, headers={"X-Request-ID": request_id_context.get()})
        outcome["status"] = response.status_code
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        outcome["errorCode"] = "backend_http_error"
        status = exc.response.status_code
        messages = {
            400: "The backend rejected the tool parameters.",
            401: "Backend tool authentication failed.",
            404: "The campsite was not found or is not listed.",
        }
        return {
            "error": messages.get(status, "The backend tool request failed."),
            "status_code": status,
        }
    except httpx.TimeoutException:
        outcome["errorCode"] = "backend_timeout"
        return {"error": "The backend tool request timed out."}
    except httpx.RequestError:
        outcome["errorCode"] = "backend_network_error"
        return {"error": "The backend tool service could not be reached."}
    try:
        data = response.json()
    except ValueError:
        outcome["errorCode"] = "invalid_json"
        return {"error": "The backend tool returned invalid JSON."}
    if not isinstance(data, expected_type):
        outcome["errorCode"] = "invalid_response"
        return {"error": "The backend tool returned an unexpected response structure."}
    return data


async def search_campsites(
    province: str | None = None,
    category: str | None = None,
    guests: int | None = None,
    max_price_vnd: int | None = None,
    services: list[str] | None = None,
    verified_only: bool | None = None,
) -> list[dict[str, Any]] | dict[str, Any]:
    """Find listed campsites matching the traveler's preferences.

    Args:
        province: Province to search in; omit to search all provinces.
        category: One of forest_mountain, beachfront, lakeside, glamping, or
            family_friendly; omit to search all categories.
        guests: Required guest count used to filter by campsite capacity.
        max_price_vnd: Maximum base price in Vietnamese dong (VND).
        services: Required backend service identifiers, sent as a comma-separated
            filter; omit or pass an empty list for no service filter.
        verified_only: True to require verified campsites, False to include
            unverified campsites too; omit to use the backend default.

    Returns:
        A list of campsite objects with backend camelCase fields: id, name,
        province, district, address, latitude, longitude, category, description,
        areaHa, basePriceVnd, maxCapacity, services, isActive, ownerBusinessName,
        verificationStatus, isVerified, reviewCount, avgRating, avgCleanliness,
        avgInfrastructure, facilities, accessibility, and coverPhotoPath. An empty
        list means no matches. Availability requires get_availability. On failure,
        returns a dict with error and, for HTTP failures, status_code.
    """
    params: dict[str, str | int] = {}
    for key, value in (
        ("province", province),
        ("category", category),
        ("guests", guests),
        ("maxPriceVnd", max_price_vnd),
    ):
        if value is not None and value != "":
            params[key] = value
    if services:
        params["services"] = ",".join(services)
    if verified_only is not None:
        params["verifiedOnly"] = "true" if verified_only else "false"
    return await _get("/internal/tools/search-campsites", list, params)


async def get_campsite(campsite_id: str) -> dict[str, Any]:
    """Retrieve current details for one listed campsite before recommending it.

    Args:
        campsite_id: Campsite UUID returned by search_campsites.

    Returns:
        One campsite object with the same camelCase fields as search_campsites,
        including location, basePriceVnd, maxCapacity, services, verification,
        review averages, facilities, accessibility, and coverPhotoPath. This does
        not include date-specific availability. On failure, returns a dict with
        error and, for HTTP failures, status_code (404 for missing/unlisted sites).
    """
    return await _get(f"/internal/tools/campsites/{quote(campsite_id, safe='')}", dict)


async def get_availability(
    campsite_id: str, date_from: str, date_to: str
) -> list[dict[str, Any]] | dict[str, Any]:
    """Check daily campsite capacity and remaining spaces for a date range.

    Args:
        campsite_id: Campsite UUID returned by search_campsites or get_campsite.
        date_from: First day to check, in YYYY-MM-DD format.
        date_to: Last day to check (inclusive), in YYYY-MM-DD format.

    Returns:
        A list of daily objects with day, capacity, booked, remaining, and
        isClosed. A closed day is not bookable even if remaining is positive.
        An empty list means the backend returned no daily entries. On failure,
        returns a dict with error and, for HTTP failures, status_code (400 for
        invalid dates or 404 for a missing/unlisted campsite).
    """
    return await _get(
        f"/internal/tools/campsites/{quote(campsite_id, safe='')}/availability",
        list,
        {"from": date_from, "to": date_to},
    )


# Pass this registry to Agent(tools=BACKEND_TOOLS) when agent wiring is added.
# FunctionTool exposes each function's name, type hints, and docstring to ADK.
BACKEND_TOOLS: list[FunctionTool] = [
    FunctionTool(func=search_campsites),
    FunctionTool(func=get_campsite),
    FunctionTool(func=get_availability),
]
