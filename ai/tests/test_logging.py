import asyncio
import json
import logging

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import tools
from app.logging_config import JsonFormatter, RequestLoggingMiddleware, logger, request_id_context
from app.main import app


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


def test_incoming_request_id_and_redaction(records):
    with TestClient(app) as client:
        response = client.get('/health?token=private-secret', headers={
            'X-Request-ID': 'ai-trace', 'Authorization': 'Bearer private-secret',
        })
        assert response.json() == {'ok': True}
        assert response.headers['X-Request-ID'] == 'ai-trace'
        invalid = client.get('/missing', headers={'X-Request-ID': 'bad id'})
        assert invalid.status_code == 404
        assert len(invalid.headers['X-Request-ID']) == 36
    own = [record for record in records if record.name == 'vietcamp.ai']
    assert [r.getMessage() for r in own[:2]] == ['request.started', 'request.completed']
    assert own[1].fields['requestId'] == 'ai-trace'
    assert own[1].fields['durationMs'] >= 0
    assert 'private-secret' not in ''.join(JsonFormatter().format(r) for r in own)
    assert request_id_context.get() is None


def test_unexpected_error_keeps_trace_header_and_sanitizes_stack(records):
    fixture = FastAPI()
    fixture.add_middleware(RequestLoggingMiddleware)

    @fixture.get('/fail')
    async def fail():
        raise RuntimeError('private-chat-text')

    with TestClient(fixture) as client:
        result = client.get('/fail', headers={'X-Request-ID': 'failed-trace'})
    assert result.status_code == 500
    assert result.headers['X-Request-ID'] == 'failed-trace'
    failed = next(r for r in records if r.getMessage() == 'request.failed')
    assert failed.fields['stack']
    assert failed.fields['requestId'] == 'failed-trace'
    assert 'private-chat-text' not in JsonFormatter().format(failed)
    assert request_id_context.get() is None


def test_concurrent_requests_forward_isolated_ids_to_backend(monkeypatch, records):
    fixture = FastAPI()
    fixture.add_middleware(RequestLoggingMiddleware)
    seen = []

    async def backend(request):
        await asyncio.sleep(0)
        seen.append(request.headers['X-Request-ID'])
        return httpx.Response(200, json=[])

    @fixture.get('/tool')
    async def call_tool():
        return await tools.get_availability('11111111-1111-4111-8111-111111111111', 'private-date', '2026-01-02')

    async def run():
        async with httpx.AsyncClient(base_url='https://backend.example', transport=httpx.MockTransport(backend)) as backend_client:
            monkeypatch.setattr(tools, '_client', backend_client)
            async with httpx.AsyncClient(base_url='http://ai', transport=httpx.ASGITransport(app=fixture)) as client:
                responses = await asyncio.gather(*[
                    client.get('/tool', headers={'X-Request-ID': value})
                    for value in ['trace-one', 'trace-two']
                ])
            assert [r.headers['X-Request-ID'] for r in responses] == ['trace-one', 'trace-two']
        assert request_id_context.get() is None

    asyncio.run(run())
    assert sorted(seen) == ['trace-one', 'trace-two']
    assert 'X-Request-ID' not in tools._client.headers
    tool_records = [r for r in records if r.getMessage().startswith('tool.')]
    assert len(tool_records) == 4
    for trace in seen:
        assert len([r for r in tool_records if r.fields['requestId'] == trace]) == 2
    assert 'private-date' not in ''.join(JsonFormatter().format(r) for r in tool_records)


def test_standalone_failures_are_logged_and_context_is_reset(monkeypatch, records):
    monkeypatch.setattr(tools, '_client', None)
    monkeypatch.delenv('BACKEND_URL', raising=False)
    result = asyncio.run(tools.get_campsite('11111111-1111-4111-8111-111111111111'))
    assert result['error']
    assert request_id_context.get() is None
    failed = next(r for r in records if r.getMessage() == 'tool.failed')
    assert failed.fields['errorCode'] == 'configuration_error'
    record = json.loads(JsonFormatter().format(failed))
    assert record['service'] == 'ai'
    assert record['requestId']


@pytest.mark.parametrize('outcome', [401, 500, 'timeout'])
def test_backend_failure_logs_are_safe_and_correlated(monkeypatch, records, outcome):
    def handler(request):
        assert request.headers['X-Request-ID'] == 'backend-failure'
        if outcome == 'timeout':
            raise httpx.ReadTimeout('private-credential', request=request)
        return httpx.Response(outcome, text='private-credential')

    async def run():
        token = request_id_context.set('backend-failure')
        try:
            async with httpx.AsyncClient(base_url='http://backend', transport=httpx.MockTransport(handler)) as client:
                monkeypatch.setattr(tools, '_client', client)
                assert 'error' in await tools.get_campsite('some-id')
        finally:
            request_id_context.reset(token)

    asyncio.run(run())
    failure = next(r for r in records if r.getMessage() == 'tool.failed')
    assert failure.fields['requestId'] == 'backend-failure'
    assert failure.fields['errorCode'] == ('backend_timeout' if outcome == 'timeout' else 'backend_http_error')
    assert 'private-credential' not in JsonFormatter().format(failure)
    if outcome == 500:
        assert failure.levelno == logging.ERROR


@pytest.mark.parametrize('cancelled', [False, True])
def test_disconnect_and_cancellation_reset_context(records, cancelled):
    async def inner(scope, receive, send):
        assert request_id_context.get() == 'disconnect-test'
        if cancelled:
            raise asyncio.CancelledError()
        assert (await receive())['type'] == 'http.disconnect'

    async def receive():
        return {'type': 'http.disconnect'}

    async def send(message):
        raise AssertionError('A disconnected client should not receive a response')

    async def run():
        middleware = RequestLoggingMiddleware(inner)
        scope = {'type': 'http', 'method': 'GET', 'path': '/slow',
                 'headers': [(b'x-request-id', b'disconnect-test')]}
        if cancelled:
            with pytest.raises(asyncio.CancelledError):
                await middleware(scope, receive, send)
        else:
            await middleware(scope, receive, send)
        assert request_id_context.get() is None

    asyncio.run(run())
    aborted = next(r for r in records if r.getMessage() == 'request.aborted')
    assert aborted.fields['status'] == 499
