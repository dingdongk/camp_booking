import asyncio
import importlib
import inspect

import httpx
import pytest
from google.adk.agents.invocation_context import InvocationContext
from google.adk.sessions import InMemorySessionService
from google.adk.tools import FunctionTool, ToolContext

from app import tools
from app.config import get_tool_config


CAMPSITE_ID = "11111111-1111-4111-8111-111111111111"
TOKEN = "test-secret-never-return"
CAMPSITE = {
    "id": CAMPSITE_ID,
    "name": "Lake Camp",
    "province": "Lam Dong",
    "basePriceVnd": 150000,
    "maxCapacity": 12,
    "services": ["campfire"],
    "isVerified": True,
    "avgRating": None,
    "coverPhotoPath": None,
}


@pytest.fixture(autouse=True)
def tool_env(monkeypatch):
    monkeypatch.setenv("BACKEND_URL", "https://backend.example/")
    monkeypatch.setenv("TOOL_API_TOKEN", TOKEN)
    monkeypatch.setattr(tools, "_client", None)


def run_with_backend(monkeypatch, handler, call):
    real_client = httpx.AsyncClient

    def make_client(**kwargs):
        return real_client(**kwargs, transport=httpx.MockTransport(handler))

    monkeypatch.setattr(httpx, "AsyncClient", make_client)

    async def run():
        try:
            return await call()
        finally:
            if tools._client is not None:
                await tools._client.aclose()

    return asyncio.run(run())


def test_search_campsites_validates_then_delegates_to_hybrid_search(monkeypatch):
    from app import search as search_module
    from app.search_schemas import SearchCampsitesOutput

    captured = {}

    async def fake_hybrid_search(search_input, vertex):
        captured["description_query"] = search_input.description_query
        captured["conditions"] = search_input.conditions
        return SearchCampsitesOutput(status="ok", request_id="req-1")

    async def fake_get_vertex_search():
        return object()

    monkeypatch.setattr(search_module, "hybrid_search", fake_hybrid_search)
    monkeypatch.setattr("app.vertex_search.get_vertex_search", fake_get_vertex_search)

    result = asyncio.run(tools.search_campsites(
        description_query="camping near a waterfall",
        conditions=[{"field": "base_price_vnd", "op": "between", "min": 400000, "max": 600000}],
    ))
    assert result["status"] == "ok"
    assert result["request_id"] == "req-1"
    assert captured["description_query"] == "camping near a waterfall"
    assert captured["conditions"][0].field == "base_price_vnd"


def test_search_campsites_rejects_invalid_conditions_without_calling_hybrid_search(monkeypatch):
    called = False

    async def fake_hybrid_search(search_input, vertex):
        nonlocal called
        called = True

    monkeypatch.setattr("app.search.hybrid_search", fake_hybrid_search)
    result = asyncio.run(tools.search_campsites(description_query="x", conditions=[{"field": "owner_id", "op": "eq", "value": "1"}]))
    assert result["status"] == "unavailable"
    assert called is False


def test_search_campsites_dependency_failure_is_a_safe_unavailable_result(monkeypatch):
    async def failing_get_vertex_search():
        raise RuntimeError("Vertex is down")

    monkeypatch.setattr("app.vertex_search.get_vertex_search", failing_get_vertex_search)
    result = asyncio.run(tools.search_campsites(description_query="camping"))
    assert result["status"] == "unavailable"
    assert result["results"] == []


def test_detail_and_availability(monkeypatch):
    days = [{
        "day": "2026-12-01", "capacity": 12, "booked": 4,
        "remaining": 8, "isClosed": False,
    }]

    def handler(request):
        assert request.headers["Authorization"] == f"Bearer {TOKEN}"
        assert request.method == "GET"
        if request.url.path.endswith("/availability"):
            assert request.url.path == f"/internal/tools/campsites/{CAMPSITE_ID}/availability"
            assert dict(request.url.params) == {"from": "2026-12-01", "to": "2026-12-02"}
            return httpx.Response(200, json=days)
        assert request.url.path == f"/internal/tools/campsites/{CAMPSITE_ID}"
        assert not request.url.params
        return httpx.Response(200, json=CAMPSITE)

    async def call():
        assert await tools.get_campsite(CAMPSITE_ID) == CAMPSITE
        assert await tools.get_availability(CAMPSITE_ID, "2026-12-01", "2026-12-02") == days

    run_with_backend(monkeypatch, handler, call)


CALLS = [
    lambda: tools.get_campsite(CAMPSITE_ID),
    lambda: tools.get_availability(CAMPSITE_ID, "2026-12-01", "2026-12-02"),
]


@pytest.mark.parametrize("call", CALLS)
@pytest.mark.parametrize("status", [400, 401, 404, 500, 503, 302])
def test_http_errors_are_safe_results(monkeypatch, call, status):
    def handler(request):
        return httpx.Response(
            status, text=f"private upstream error {TOKEN}",
            headers={"Location": "https://other.example/"},
        )

    result = run_with_backend(monkeypatch, handler, call)
    assert result["error"]
    assert result["status_code"] == status
    assert TOKEN not in str(result)
    assert "private upstream" not in str(result)


@pytest.mark.parametrize("call", CALLS)
@pytest.mark.parametrize("error_type", [httpx.ReadTimeout, httpx.ConnectError])
def test_network_errors_are_safe_results(monkeypatch, call, error_type):
    def handler(request):
        raise error_type(f"private error {TOKEN}", request=request)

    result = run_with_backend(monkeypatch, handler, call)
    assert result["error"]
    assert TOKEN not in str(result)


@pytest.mark.parametrize("call", CALLS)
@pytest.mark.parametrize("body", [b"not json", b"null", b'"unexpected string"'])
def test_invalid_response_is_error(monkeypatch, call, body):
    result = run_with_backend(
        monkeypatch, lambda request: httpx.Response(200, content=body), call,
    )
    assert result["error"]


@pytest.mark.parametrize("missing", ["BACKEND_URL", "TOOL_API_TOKEN"])
@pytest.mark.parametrize("call", CALLS)
def test_missing_config_is_reported_at_call_time(monkeypatch, missing, call):
    monkeypatch.delenv(missing)
    result = asyncio.run(call())
    assert missing in result["error"]
    assert TOKEN not in str(result)
    assert tools._client is None


def test_import_without_configuration(monkeypatch):
    monkeypatch.delenv("BACKEND_URL")
    monkeypatch.delenv("TOOL_API_TOKEN")
    importlib.reload(tools)
    assert tools._client is None


@pytest.mark.parametrize("url", [
    "not-a-url", "ftp://backend.example", "https://user:secret@backend.example",
    "https://backend.example/internal/tools", "https://backend.example/?token=secret",
])
def test_invalid_config_does_not_expose_values(monkeypatch, url):
    monkeypatch.setenv("BACKEND_URL", url)
    with pytest.raises(ValueError, match="BACKEND_URL must") as exc:
        get_tool_config()
    assert url not in str(exc.value)


@pytest.mark.parametrize("tool_name", [
    "search_campsites", "get_campsite", "get_availability",
])
def test_adk_can_build_tool_declarations(tool_name):
    registered_tool = next(tool for tool in tools.BACKEND_TOOLS if tool.name == tool_name)
    assert isinstance(registered_tool, FunctionTool)
    function = getattr(tools, tool_name)
    assert registered_tool.func is function
    declaration = registered_tool._get_declaration()
    assert declaration.name == function.__name__
    docstring = inspect.getdoc(function)
    assert declaration.description == docstring
    schema = declaration.parameters_json_schema
    assert set(schema["properties"]) == set(inspect.signature(function).parameters)
    required = {
        name for name, parameter in inspect.signature(function).parameters.items()
        if parameter.default is inspect.Parameter.empty
    }
    assert set(schema.get("required", [])) == required
    for name in schema["properties"]:
        assert f"{name}:" in declaration.description
    assert "Args:" in docstring
    assert "Returns:" in docstring


@pytest.mark.parametrize("tool_name,args,path,payload", [
    (
        "get_campsite", {"campsite_id": CAMPSITE_ID},
        f"/internal/tools/campsites/{CAMPSITE_ID}", CAMPSITE,
    ),
    (
        "get_availability",
        {"campsite_id": CAMPSITE_ID, "date_from": "2026-12-01", "date_to": "2026-12-02"},
        f"/internal/tools/campsites/{CAMPSITE_ID}/availability",
        [{"day": "2026-12-01", "capacity": 12, "booked": 4, "remaining": 8, "isClosed": False}],
    ),
])
@pytest.mark.parametrize("outcome", ["success", "unauthorized", "timeout"])
def test_registered_tools_execute_through_adk(monkeypatch, tool_name, args, path, payload, outcome):
    def handler(request):
        assert request.url.path == path
        assert request.headers["Authorization"] == f"Bearer {TOKEN}"
        if tool_name == "get_availability":
            assert dict(request.url.params) == {"from": "2026-12-01", "to": "2026-12-02"}
        if outcome == "timeout":
            raise httpx.ReadTimeout(TOKEN, request=request)
        if outcome == "unauthorized":
            return httpx.Response(401, text=TOKEN)
        return httpx.Response(200, json=payload)

    async def call():
        session_service = InMemorySessionService()
        session = await session_service.create_session(app_name="tool-tests", user_id="test-user")
        context = ToolContext(InvocationContext(
            session_service=session_service, session=session, invocation_id="tool-test",
        ))
        registered_tool = next(tool for tool in tools.BACKEND_TOOLS if tool.name == tool_name)
        return await registered_tool.run_async(args=args, tool_context=context)

    result = run_with_backend(monkeypatch, handler, call)
    if outcome == "success":
        assert result == payload
    else:
        assert result["error"]
        assert TOKEN not in str(result)
        if outcome == "unauthorized":
            assert result["status_code"] == 401


def test_search_campsites_tool_executes_through_adk(monkeypatch):
    from app.search_schemas import SearchCampsitesOutput

    async def fake_hybrid_search(search_input, vertex):
        return SearchCampsitesOutput(status="ok", request_id="req-adk")

    async def fake_get_vertex_search():
        return object()

    monkeypatch.setattr("app.search.hybrid_search", fake_hybrid_search)
    monkeypatch.setattr("app.vertex_search.get_vertex_search", fake_get_vertex_search)

    async def call():
        session_service = InMemorySessionService()
        session = await session_service.create_session(app_name="tool-tests", user_id="test-user")
        context = ToolContext(InvocationContext(
            session_service=session_service, session=session, invocation_id="tool-test",
        ))
        registered_tool = next(tool for tool in tools.BACKEND_TOOLS if tool.name == "search_campsites")
        return await registered_tool.run_async(args={"description_query": "camping near a waterfall"}, tool_context=context)

    result = asyncio.run(call())
    assert result["status"] == "ok"
    assert result["request_id"] == "req-adk"
