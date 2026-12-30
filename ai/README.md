# ai

Stateless Python AI service (Google ADK + Gemini on Vertex AI), deployed to Cloud Run.

```powershell
uv sync
uv run uvicorn app.main:app --reload --port 8080   # http://localhost:8080/health
uv run pytest
```

Deploy: `gcloud run deploy vietcamp-ai --source . --region asia-southeast1` (service account with the Vertex AI User role).

## Request and tool logs

Application logs are JSON on stdout, visible locally and in `docker compose logs -f ai backend`
(run from `camp_booking/`). Records include timestamp, level, service, requestId, method/path,
status, durationMs, and tool name when applicable. Events are `request.started/completed/failed/aborted`
and `tool.started/completed/failed`. Bodies, query values, tokens, chat text and raw exception
messages are excluded. Unexpected HTTP errors include sanitized code locations. Structured HTTP
logs replace Uvicorn's raw access lines; HTTPX/HTTPCore info/debug output is suppressed to avoid
logging URLs with query values.

An incoming valid `X-Request-ID` (1–64 letters/digits/underscore/hyphen) is returned on responses
and propagated to backend tool requests. Each concurrent request uses an isolated ContextVar,
which is reset on completion/error. Standalone tool calls generate an ID automatically.
The shared HTTP client does not store request IDs in its default headers.

```powershell
curl.exe -i -H "X-Request-ID: trace-demo-001" http://localhost:8080/health
docker compose logs --since 5m ai backend | Select-String 'trace-demo-001'
```

Use `uv run pytest` for request/tool/concurrency/error and existing ADK tests. Model credentials
are not needed for these tests - agent/search tests use a fake model and mocked Vertex AI clients.
`POST /internal/chat` (ADK agent) is the only chat/search entry point; it is called by `backend`
only. Swagger/ReDoc/OpenAPI routes are disabled - there is no browsable ingress into this service
other than through `backend`. There is still no public frontend chat transport or persistence.
