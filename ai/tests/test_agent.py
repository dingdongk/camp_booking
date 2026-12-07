import asyncio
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


def function_call_event(name: str, call_id: str, args: dict | None = None) -> Event:
    return Event(author="model", content=types.Content(
        role="model", parts=[types.Part(function_call=types.FunctionCall(name=name, args=args or {}, id=call_id))],
    ))


class FakeRunner:
    def __init__(self, events):
        self.events = events
        self.abort_signal = None
        self.consumed = 0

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
