import asyncio
from uuid import uuid4

from google.adk.events import Event
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agent import ChatOutput, build_agent
from app.logging_config import log, request_id_context
from app.search import pop_search_calls, start_search_calls

APP_NAME = "vietcamp-ai"
MAX_SEARCH_CALLS = 4
MAX_TOOL_CALLS = 8
RUN_TIMEOUT_SECONDS = 60.0

_session_service = InMemorySessionService()
_runner: Runner | None = None


def _get_runner() -> Runner:
    global _runner
    if _runner is None:
        _runner = Runner(app_name=APP_NAME, agent=build_agent(), session_service=_session_service)
    return _runner


def _history_event(role: str, content: str) -> Event:
    author = "user" if role == "user" else _get_runner().agent.name
    return Event(author=author, content=types.Content(role=role, parts=[types.Part(text=content)]))


async def run_chat(user_id: str, history: list[dict], message: str) -> dict:
    runner = _get_runner()
    request_id = request_id_context.get() or ""
    start_search_calls(request_id)
    session_id = str(uuid4())
    session = await _session_service.create_session(app_name=APP_NAME, user_id=user_id, session_id=session_id)
    for turn in history:
        await _session_service.append_event(session, _history_event(turn["role"], turn["content"]))

    abort_signal = asyncio.Event()
    tool_calls = 0
    search_calls = 0
    tool_calls_list: list[dict] = []
    reply_text = ""
    last_search_response: dict | None = None
    seen_ids: set[str] = set()
    get_campsite_call_args: dict[str, str] = {}

    async def drive() -> None:
        nonlocal tool_calls, search_calls, reply_text, last_search_response
        async for event in runner.run_async(
            user_id=user_id, session_id=session_id,
            new_message=types.Content(role="user", parts=[types.Part(text=message)]),
            abort_signal=abort_signal,
        ):
            for call in event.get_function_calls():
                tool_calls += 1
                if call.name == "search_campsites":
                    search_calls += 1
                elif call.name == "get_campsite":
                    call_args = dict(call.args) if call.args else {}
                    campsite_id = call_args.get("campsite_id")
                    if campsite_id:
                        get_campsite_call_args[call.id] = campsite_id
                tool_calls_list.append({"tool": call.name, "callId": call.id, "args": dict(call.args) if call.args else {}})
                log("info", "chat.tool_call", requestId=request_id, userId=user_id, tool=call.name, callId=call.id)
            for response in event.get_function_responses():
                if response.name == "search_campsites" and response.response:
                    last_search_response = response.response
                    for result_item in response.response.get("results", []):
                        result_campsite_id = result_item.get("campsite_id")
                        if result_campsite_id:
                            seen_ids.add(result_campsite_id)
                elif response.name == "get_campsite" and response.response:
                    campsite_id = response.response.get("id")
                    if campsite_id:
                        seen_ids.add(campsite_id)
                    elif response.response.get("status_code") == 404:
                        failed_id = get_campsite_call_args.get(response.id)
                        if failed_id:
                            seen_ids.discard(failed_id)
            if event.is_final_response() and event.content and event.content.parts:
                reply_text = "".join(part.text or "" for part in event.content.parts)
            if tool_calls > MAX_TOOL_CALLS or search_calls > MAX_SEARCH_CALLS:
                abort_signal.set()

    try:
        await asyncio.wait_for(drive(), timeout=RUN_TIMEOUT_SECONDS)
    except asyncio.TimeoutError:
        abort_signal.set()
        log("warn", "chat.timeout", requestId=request_id, userId=user_id)

    if not reply_text:
        reply_text = "I couldn't finish within the allowed number of tool calls. Could you narrow your request?"

    reply = reply_text
    campsite_ids: list[str] = []
    campsite_highlights: dict[str, str] = {}
    try:
        parsed = ChatOutput.model_validate_json(reply_text)
        reply = parsed.reply
        valid_campsites = [c for c in parsed.campsites if c.campsite_id in seen_ids]
        campsite_ids = [c.campsite_id for c in valid_campsites]
        campsite_highlights = {c.campsite_id: c.highlight for c in valid_campsites}
    except Exception:
        pass

    filters = {c["field"]: c for c in (last_search_response or {}).get("applied_conditions", [])}
    log("info", "chat.completed", requestId=request_id, userId=user_id, toolCalls=tool_calls, searchCalls=search_calls, reply=reply)
    return {
        "reply": reply,
        "filters": filters,
        "campsite_ids": campsite_ids,
        "campsite_highlights": campsite_highlights,
        "tool_calls": tool_calls_list,
        "search_calls": pop_search_calls(request_id),
    }
