"""Read-only backend catalog functions and their Google ADK tool registry."""

from typing import Any
import time
from urllib.parse import quote

import httpx
from google.adk.tools import FunctionTool

from app.config import get_tool_config
from app.logging_config import log, request_id, request_id_context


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
    q: str,
    semantic_query: str | None = None,
    conditions: list[dict] | None = None,
    preferences: list[str] | None = None,
    sort: dict | None = None,
    limit: int = 10,
) -> dict[str, Any]:
    """Find listed campsites matching the traveler's request: full-text + semantic chunk
    search, grouped per campsite, filtered against live PostgreSQL facts, then reranked.

    Args:
        q: The traveler's full request, in English, used for reranking and intent
            checking; never drop or rewrite the user's actual requirements here.
        semantic_query: Optional short English phrase capturing what to search for
            semantically (e.g. "camping near a waterfall"); omit to reuse q.
        conditions: Optional list of hard filters, each a dict with "field", "op",
            and one of "value" (eq/lt/lte/gt/gte), "min"/"max" (between), or
            "values" (in/contains_all/contains_any/contains_none). Allowed fields:
            base_price_vnd, max_capacity, area_ha, province, district, category,
            facilities, accessibility, is_verified, avg_rating, review_count. Only
            include a condition when the user stated or clearly implied it; all
            conditions are combined with AND.
        preferences: Optional list of soft preferences (not hard requirements) used
            to help ranking and explanation, e.g. ["near a waterfall"].
        sort: Optional dict with "field" (relevance, base_price_vnd, max_capacity,
            avg_rating, or review_count) and "direction" (asc or desc); omit for
            relevance order.
        limit: Maximum number of results to return, 1 to 20.

    Returns:
        A dict with: status ("ok", "no_matches", or "unavailable"),
        applied_conditions (the conditions actually enforced), results (list of
        campsite_id, name, current facts, matched_evidence chunks, condition_checks,
        and rerank_score), unresolved_requirements, and request_id. On dependency
        failure the dict still has this shape with status "unavailable".
    """
    from app.search import hybrid_search
    from app.search_schemas import SearchCampsitesInput
    from app.vertex_search import get_vertex_search

    try:
        search_input = SearchCampsitesInput(
            q=q, semantic_query=semantic_query, conditions=conditions or [],
            preferences=preferences or [], sort=sort, limit=limit,
        )
    except ValueError as error:
        return {"status": "unavailable", "error": f"Invalid search arguments: {error}"}

    current_id = request_id_context.get() or request_id()
    token = request_id_context.set(current_id)
    started = time.perf_counter()
    log("info", "tool.started", requestId=current_id, tool="search_campsites", method="HYBRID", path="search_campsites")
    try:
        vertex = await get_vertex_search()
        result = await hybrid_search(search_input, vertex)
        log("info", "tool.completed", requestId=current_id, tool="search_campsites",
            durationMs=round((time.perf_counter() - started) * 1000, 2), status=result.status)
        return result.model_dump(mode="json")
    except Exception as error:
        log("error", "tool.failed", requestId=current_id, tool="search_campsites",
            errorCode="search_unavailable", errorType=type(error).__name__,
            durationMs=round((time.perf_counter() - started) * 1000, 2))
        return {"status": "unavailable", "applied_conditions": [], "results": [],
                "unresolved_requirements": [], "request_id": current_id}
    finally:
        request_id_context.reset(token)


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


BACKEND_TOOLS: list[FunctionTool] = [
    FunctionTool(func=search_campsites),
    FunctionTool(func=get_campsite),
    FunctionTool(func=get_availability),
]
