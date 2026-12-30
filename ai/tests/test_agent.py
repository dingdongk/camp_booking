import asyncio
import json
import logging

import pytest
from google.adk.events import Event
from google.genai import types

from app import runner as runner_module
from app.logging_config import logger


@pytest.fixture
def records():
    captured = []

    class Capture(logging.Handler):
        def emit(self, record):
            captured.append(record)

    handler = Capture()
    logger.addHandler(handler)
    yield captured
    logger.removeHandler(handler)


def text_event(text: str) -> Event:
    return Event(author="model", content=types.Content(role="model", parts=[types.Part(text=text)]))


def structured_text_event(reply: str, campsites: list[dict] | None = None) -> Event:
    return text_event(json.dumps({"reply": reply, "campsites": campsites or []}))


def function_call_event(name: str, call_id: str, args: dict | None = None) -> Event:
    return Event(author="model", content=types.Content(
        role="model", parts=[types.Part(function_call=types.FunctionCall(name=name, args=args or {}, id=call_id))],
    ))


def function_response_event(name: str, call_id: str, response: dict) -> Event:
    return Event(author="model", content=types.Content(
        role="model", parts=[types.Part(function_response=types.FunctionResponse(name=name, id=call_id, response=response))],
    ))


class _FakeAgent:
    name = "assistant"


class FakeRunner:
    def __init__(self, events):
        self.events = events
        self.abort_signal = None
        self.consumed = 0
        self.agent = _FakeAgent()

    def run_async(self, *, user_id, session_id, new_message, abort_signal):
        self.abort_signal = abort_signal
        return self._generate()

    async def _generate(self):
        for event in self.events:
            if self.abort_signal.is_set():
                return
            self.consumed += 1
            yield event
            await asyncio.sleep(0)


@pytest.fixture(autouse=True)
def reset_runner(monkeypatch):
    monkeypatch.setattr(runner_module, "_runner", None)
    yield
    monkeypatch.setattr(runner_module, "_runner", None)


def install_fake_runner(monkeypatch, events):
    fake = FakeRunner(events)
    monkeypatch.setattr(runner_module, "_runner", fake)
    return fake


def test_clarifying_question_is_returned_with_no_tool_calls(monkeypatch):
    install_fake_runner(monkeypatch, [text_event("What dates and how many guests?")])
    result = asyncio.run(runner_module.run_chat("user-1", [], "I want to go camping"))
    assert result["reply"] == "What dates and how many guests?"


def test_tool_call_is_counted_then_final_text_is_returned(monkeypatch):
    fake = install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        text_event("Here are 3 great options."),
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "near a waterfall"))
    assert result["reply"] == "Here are 3 great options."
    assert fake.consumed == 2


def test_each_tool_call_is_logged_with_its_name(monkeypatch, records):
    install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        function_call_event("get_availability", "call-2", {"campsite_id": "x"}),
        text_event("Here are 3 great options."),
    ])
    asyncio.run(runner_module.run_chat("user-1", [], "near a waterfall"))
    tool_call_logs = [r for r in records if r.getMessage() == "chat.tool_call"]
    assert [r.fields["tool"] for r in tool_call_logs] == ["search_campsites", "get_availability"]
    assert all("args" not in r.fields for r in tool_call_logs)


def test_tool_call_budget_stops_the_loop_without_a_final_response(monkeypatch):
    fake = install_fake_runner(monkeypatch, [
        function_call_event("get_campsite", f"call-{i}") for i in range(10)
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "tell me about K50"))
    assert fake.consumed == runner_module.MAX_TOOL_CALLS + 1
    assert "couldn't finish" in result["reply"]


def test_search_call_budget_stops_the_loop_before_the_tool_call_budget(monkeypatch):
    fake = install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", f"call-{i}", {"q": "x"}) for i in range(10)
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "find me anything"))
    assert fake.consumed == runner_module.MAX_SEARCH_CALLS + 1
    assert "couldn't finish" in result["reply"]


def test_the_nth_search_call_at_the_budget_is_allowed_to_complete(monkeypatch):
    events = [function_call_event("search_campsites", f"call-{i}", {"q": "x"}) for i in range(runner_module.MAX_SEARCH_CALLS)]
    events.append(text_event("Here is the final answer."))
    fake = install_fake_runner(monkeypatch, events)
    result = asyncio.run(runner_module.run_chat("user-1", [], "find me anything"))
    assert fake.consumed == runner_module.MAX_SEARCH_CALLS + 1
    assert result["reply"] == "Here is the final answer."


def test_timeout_returns_a_safe_fallback_reply_instead_of_hanging(monkeypatch):
    monkeypatch.setattr(runner_module, "RUN_TIMEOUT_SECONDS", 0.01)

    class HangingRunner:
        def run_async(self, *, user_id, session_id, new_message, abort_signal):
            return self._generate()

        async def _generate(self):
            await asyncio.sleep(1)
            yield text_event("too late")

    monkeypatch.setattr(runner_module, "_runner", HangingRunner())
    result = asyncio.run(runner_module.run_chat("user-1", [], "slow request"))
    assert "couldn't finish" in result["reply"]


def test_campsite_ids_are_extracted_from_the_models_structured_output(monkeypatch):
    install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        function_response_event("search_campsites", "call-1", {"results": [{"campsite_id": "a"}, {"campsite_id": "b"}]}),
        structured_text_event("Here are 2 great options.", [
            {"campsite_id": "a", "highlight": "Great for a."},
            {"campsite_id": "b", "highlight": "Great for b."},
        ]),
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "near a waterfall"))
    assert result["reply"] == "Here are 2 great options."
    assert result["campsite_ids"] == ["a", "b"]
    assert result["campsite_highlights"] == {"a": "Great for a.", "b": "Great for b."}


def test_seen_ids_accumulate_across_multiple_search_calls_in_one_turn(monkeypatch):
    install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        function_response_event("search_campsites", "call-1", {"results": [{"campsite_id": "old"}]}),
        function_call_event("search_campsites", "call-2", {"q": "lake"}),
        function_response_event("search_campsites", "call-2", {"results": [{"campsite_id": "new"}]}),
        structured_text_event("Here it is.", [{"campsite_id": "old", "highlight": "Still a match."}]),
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "near a lake"))
    assert result["campsite_ids"] == ["old"]


def test_campsite_ids_filters_out_an_id_the_model_never_saw(monkeypatch):
    install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        function_response_event("search_campsites", "call-1", {"results": [{"campsite_id": "a"}]}),
        structured_text_event("Here it is.", [
            {"campsite_id": "a", "highlight": "Real match."},
            {"campsite_id": "fabricated", "highlight": "Not real."},
        ]),
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "near a waterfall"))
    assert result["campsite_ids"] == ["a"]
    assert result["campsite_highlights"] == {"a": "Real match."}


def test_campsite_ids_excludes_an_id_get_campsite_confirmed_missing(monkeypatch):
    install_fake_runner(monkeypatch, [
        function_call_event("search_campsites", "call-1", {"q": "waterfall"}),
        function_response_event("search_campsites", "call-1", {"results": [{"campsite_id": "a"}]}),
        function_call_event("get_campsite", "call-2", {"campsite_id": "a"}),
        function_response_event("get_campsite", "call-2", {"error": "The campsite was not found or is not listed.", "status_code": 404}),
        structured_text_event("Here it is.", [{"campsite_id": "a", "highlight": "Real match."}]),
    ])
    result = asyncio.run(runner_module.run_chat("user-1", [], "near a waterfall"))
    assert result["campsite_ids"] == []
    assert result["campsite_highlights"] == {}


def test_campsite_ids_is_empty_when_search_campsites_was_never_called(monkeypatch):
    install_fake_runner(monkeypatch, [text_event("What dates and how many guests?")])
    result = asyncio.run(runner_module.run_chat("user-1", [], "I want to go camping"))
    assert result["campsite_ids"] == []


def test_history_turns_are_replayed_into_the_session_in_order(monkeypatch):
    monkeypatch.setattr(runner_module, "uuid4", lambda: "fixed-session-id")
    install_fake_runner(monkeypatch, [text_event("Got it, searching under 500k too.")])
    history = [
        {"role": "user", "content": "Find campsite in Ninh Binh with sunset view"},
        {"role": "assistant", "content": "Found 3 campsites in Ninh Binh with sunset view."},
    ]
    asyncio.run(runner_module.run_chat("user-1", history, "under 500k too"))
    session = asyncio.run(runner_module._session_service.get_session(
        app_name=runner_module.APP_NAME, user_id="user-1", session_id="fixed-session-id",
    ))
    texts = [event.content.parts[0].text for event in session.events]
    assert texts == [
        "Find campsite in Ninh Binh with sunset view",
        "Found 3 campsites in Ninh Binh with sunset view.",
    ]
