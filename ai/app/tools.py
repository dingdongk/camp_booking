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
    description_query: str,
    conditions: list[dict] | None = None,
    sort: dict | None = None,
    limit: int = 10,
) -> dict[str, Any]:
    """Search listed campsites using hybrid retrieval, structured filtering,
    and relevance ranking.

    Args:
        description_query: English text describing the desired scenery,
            atmosphere, activities, experiences, and other descriptive
            characteristics. Preserve meaningful context and negations.
            Used for lexical retrieval, semantic retrieval, and
            relevance ranking.

            Exclude requirements handled by structured conditions or
            sort; do not repeat price, location, category, facility,
            accessibility, or verification requirements here.

            May be an empty string, but only when every aspect of the
            traveler's request is already fully represented by
            conditions and sort, with no remaining descriptive,
            experiential, or qualitative intent. If any such intent
            exists, it must be included here rather than left out.

        conditions: Hard requirements combined with AND. Each condition
            contains "field", "op", and the corresponding value argument.

            Supported fields and operators:

            - base_price_vnd: Base price in VND.
            - max_capacity: Maximum guest capacity.
            - area_ha: Campsite area in hectares.
            - avg_rating: Average review rating.
            - review_count: Number of reviews.
              These numeric fields support eq, lt, lte, gt, gte, between.

            - province: Administrative province/city name. Each value
              in the list below is a single literal string — when it
              includes a parenthetical part, that parenthetical is part
              of the literal value itself and must be included exactly
              as shown. Never use only the text before the parentheses.

              Allowed values:
              "Tuyen Quang (Tuyen Quang, Ha Giang)"
              "Lao Cai (Lao Cai, Yen Bai)"
              "Thai Nguyen (Thai Nguyen, Bac Kan)"
              "Phu Tho (Phu Tho, Vinh Phuc, Hoa Binh)"
              "Bac Ninh (Bac Ninh, Bac Giang)"
              "Hung Yen (Hung Yen, Thai Binh)"
              "Hai Phong City (Hai Phong City, Hai Duong)"
              "Ninh Binh (Ninh Binh, Nam Dinh, Ha Nam)"
              "Quang Tri (Quang Binh, Quang Tri)"
              "Da Nang City (Da Nang City, Quang Nam)"
              "Quang Ngai (Quang Ngai, Kon Tum)"
              "Gia Lai (Gia Lai, Binh Dinh)"
              "Khanh Hoa (Khanh Hoa, Ninh Thuan)"
              "Lam Dong (Lam Dong, Binh Thuan, Dak Nong)"
              "Ho Chi Minh City (Ho Chi Minh City, Binh Duong, Ba Ria Vung Tau)"
              "Dong Nai (Dong Nai, Binh Phuoc)"
              "Can Tho City (Can Tho City, Soc Trang, Hau Giang)"
              "Vinh Long (Vinh Long, Ben Tre, Tra Vinh)"
              "Dong Thap (Dong Thap, Tien Giang)"
              "Ca Mau (Ca Mau, Bac Lieu)"
              "An Giang (An Giang, Kien Giang)"
              "Dak Lak (Dak Lak, Phu Yen)"
              "Tay Ninh (Tay Ninh, Long An)"
              "Ha Noi"
              "Cao Bang"
              "Lang Son"
              "Lai Chau"
              "Dien Bien"
              "Son La"
              "Quang Ninh"
              "Thanh Hoa"
              "Nghe An"
              "Ha Tinh"
              "Hue"

              The text inside parentheses lists former province names
              and other administrative units now merged into that
              province. This rule applies even when the traveler uses
              the exact name shown before the parentheses — the value
              you pass as the condition is always the full string
              shown above, parentheses included, never a shortened
              version.

              Examples:
              - Traveler says "Ninh Binh" → the condition value is
                "Ninh Binh (Ninh Binh, Nam Dinh, Ha Nam)", not
                "Ninh Binh" alone.
              - Traveler says "Binh Thuan" (a former province now
                merged into Lam Dong) → the condition value is
                "Lam Dong (Lam Dong, Binh Thuan, Dak Nong)", not
                "Lam Dong" and not "Binh Thuan" alone.

            - district: Administrative district or local area name.
              Free text defined by the campsite owner.
              Supported operators for province and district: eq, in.

            - category: Campsite category.
              Supported operators: eq, in.
              Allowed values:
              forest_mountain, beachfront, lakeside, glamping,
              family_friendly.

            - facilities: Available campsite amenities.
              Allowed values:
              Hot showers, Toilets, Electricity, Drinking water,
              BBQ area, Tent rental, Wi-Fi, Parking, Campfire area,
              On-site shop, Lifeguard on duty.

            - accessibility: Campsite accessibility features.
              Allowed values:
              Vehicle access to pitch, Step-free washrooms,
              Family friendly, Wheelchair accessible path.

              Supported operators for facilities and accessibility:
              contains_all, contains_any, contains_none.

            - is_verified: Campsite verification status.
              Supported operator: eq, with a boolean value.

            Operator definitions:

            - eq: Exactly equal to "value".
            - lt: Strictly less than "value".
            - lte: Less than or equal to "value".
            - gt: Strictly greater than "value".
            - gte: Greater than or equal to "value".
            - between: Within "min" and "max", inclusive of both bounds.
            - in: Equal to any element in "values".
            - contains_all: Contains every element in "values".
            - contains_any: Contains at least one element in "values".
            - contains_none: Contains none of the elements in "values".

            Value arguments:

            - "value": A single number, string, or boolean, depending
              on the field.
            - "min", "max": Numeric lower and upper bounds for between.
            - "values": A list of strings for in, contains_all,
              contains_any, and contains_none.

            Semantic interpretation and canonical values:

            For category, facilities, and accessibility, interpret the
            traveler's natural language and map synonyms, paraphrases,
            equivalent expressions, and clearly implied requirements
            to the appropriate supported canonical values.

            Do not rely solely on literal keyword matching. The traveler
            does not need to know or use exact database terminology.

            Distinguish mandatory requirements from soft preferences.
            Do not infer additional hard requirements that are not
            reasonably supported by the traveler's intent.

            Preserve the logical meaning of conjunctions, alternatives,
            exclusions, and numerical boundaries when selecting operators.

            Use exact canonical database values in string conditions,
            preserving spelling and capitalization without Vietnamese
            diacritics. Never invent unsupported fields or values.

            Encode structured hard requirements as conditions rather
            than relying on semantic retrieval to enforce them.

        sort: Optional sorting specification containing "field" and
            "direction".

            Supported fields:
            relevance, base_price_vnd, max_capacity, avg_rating,
            review_count.

            Direction:
            - asc: Ascending order, from lowest to highest.
            - desc: Descending order, from highest to lowest.

            If omitted, results are ordered by relevance.

        limit: Maximum number of results to return, from 1 to 20.
            Defaults to 10.

    Returns:
        A dictionary containing search status, applied_conditions,
        results, unresolved_requirements, and request_id.

        Each result contains the campsite ID, name, current facts,
        matched description evidence, condition checks, and rerank score.

        Status values:
            ok: Matching campsites were returned.
            no_matches: No matching campsites were returned.
            unavailable: The search could not be completed.

        Invalid arguments may return an error message instead of
        the standard result structure.

        Search results do not establish date-specific availability.
    """
    from app.search import hybrid_search
    from app.search_schemas import SearchCampsitesInput
    from app.vertex_search import get_vertex_search

    try:
        search_input = SearchCampsitesInput(
            description_query=description_query, conditions=conditions or [],
            sort=sort, limit=limit,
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
        One campsite object with camelCase fields: id, name, province, district,
        address, latitude, longitude, category, description, areaHa, basePriceVnd,
        maxCapacity, services, isActive, ownerBusinessName, verificationStatus,
        isVerified, reviewCount, avgRating, avgCleanliness, avgInfrastructure,
        facilities, accessibility, coverPhotoPath. These field names and casing
        are different from search_campsites' results - do not assume they match.
        This does not include date-specific availability. On failure, returns a
        dict with error and, for HTTP failures, status_code (404 for missing/
        unlisted sites).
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
