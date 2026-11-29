"""Structured application logs; payloads and exception messages are excluded."""

import asyncio
import json
import logging
import re
import sys
import time
import traceback
from contextvars import ContextVar
from datetime import datetime, timezone
from uuid import uuid4

from starlette.responses import PlainTextResponse


request_id_context: ContextVar[str | None] = ContextVar("request_id", default=None)


def request_id(value: str | None = None) -> str:
    return value if value and re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", value) else str(uuid4())


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return json.dumps({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname.lower(), "service": "ai",
            "event": record.getMessage(), **getattr(record, "fields", {}),
        })


logger = logging.getLogger("vietcamp.ai")
if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    logger.addHandler(handler)
logger.setLevel(logging.INFO)
# Keep application records separate from Uvicorn/HTTPX's logging configuration.
logger.propagate = False
# Structured lifecycle records replace raw access lines, which include query values.
logging.getLogger("uvicorn.access").disabled = True
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)


def log(level: str, event: str, **fields) -> None:
    logger.log(getattr(logging, level.upper()), event, extra={"fields": fields})


def stack_locations(error: Exception) -> list[str]:
    return [
        f"{frame.filename.replace(chr(92), '/').rsplit('/', 1)[-1]}:{frame.lineno}"
        for frame in traceback.extract_tb(error.__traceback__)[-8:]
    ]


class RequestLoggingMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers", []))
        incoming = headers.get(b"x-request-id", b"").decode("latin1")
        current_id = request_id(incoming)
        token = request_id_context.set(current_id)
        fields = {"requestId": current_id, "method": scope["method"], "path": scope["path"]}
        started = time.perf_counter()
        status = 500
        response_started = False
        disconnected = False
        log("info", "request.started", **fields)

        async def traced_receive():
            nonlocal disconnected
            message = await receive()
            if message["type"] == "http.disconnect":
                disconnected = True
            return message

        async def traced_send(message):
            nonlocal status, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status = message["status"]
                message = dict(message)
                message["headers"] = [
                    (key, value) for key, value in message.get("headers", [])
                    if key.lower() != b"x-request-id"
                ] + [(b"x-request-id", current_id.encode("ascii"))]
            await send(message)

        try:
            await self.app(scope, traced_receive, traced_send)
        except (asyncio.CancelledError, ConnectionError):
            disconnected = True
            raise
        except Exception as error:
            log("error", "request.failed", **fields, status=500,
                errorCode="internal_error", stack=stack_locations(error))
            if response_started:
                raise
            # Match Starlette's default 500 body, adding the correlation header.
            await PlainTextResponse("Internal Server Error", status_code=500)(scope, receive, traced_send)
        finally:
            try:
                log("error" if status >= 500 else "warn" if disconnected or status >= 400 else "info",
                    "request.aborted" if disconnected else "request.completed", **fields,
                    status=499 if disconnected else status,
                    durationMs=round((time.perf_counter() - started) * 1000, 2))
            finally:
                request_id_context.reset(token)
