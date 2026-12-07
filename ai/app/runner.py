import asyncio
from uuid import uuid4

from google.adk.events import Event
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agent import build_agent
from app.logging_config import log, request_id_context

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
    session_id = str(uuid4())
    session = await _session_service.create_session(app_name=APP_NAME, user_id=user_id, session_id=session_id)
    for turn in history:
        await _session_service.append_event(session, _history_event(turn["role"], turn["content"]))

    abort_signal = asyncio.Event()
    tool_calls = 0
    search_calls = 0
    reply_text = ""

    async def drive() -> None:
        nonlocal tool_calls, search_calls, reply_text
        async for event in runner.run_async(
            user_id=user_id, session_id=session_id,
            new_message=types.Content(role="user", parts=[types.Part(text=message)]),
            abort_signal=abort_signal,
        ):
            for call in event.get_function_calls():
                tool_calls += 1
                if call.name == "search_campsites":
                    search_calls += 1
                log("info", "chat.tool_call", requestId=request_id, userId=user_id, tool=call.name, callId=call.id)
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

    log("info", "chat.completed", requestId=request_id, userId=user_id, toolCalls=tool_calls, searchCalls=search_calls)
    return {"reply": reply_text, "filters": {}, "campsite_ids": []}
