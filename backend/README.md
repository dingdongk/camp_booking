# backend

Node.js + Express + TypeScript REST API: auth middleware, domain services,
chat session service and the built-in tool catalog used by the AI service.

```powershell
npm install
npm run dev        # http://localhost:4000/health
npm run typecheck
npm test
```

Imports between source files use the `.js` extension (`import { app } from './app.js'`), required by Node ESM.

## Request logs

Every request (including Swagger, health, and internal tools) writes JSON records to stdout/stderr:
`request.started`, `request.completed`, `request.aborted`, and `request.failed` for mapped errors.
Records include timestamp, level, service, requestId, method, path, status and durationMs where applicable.
Startup emits `server.started`. A disconnect is recorded as status 499 for diagnostics only.

From `camp_booking/`, view or filter Docker output in PowerShell:

```powershell
docker compose logs -f --tail 50 backend ai
docker compose logs --since 5m backend ai | Select-String 'trace-demo-001'
curl.exe -i -H "X-Request-ID: trace-demo-001" http://localhost:4000/health
```

Running `npm run dev` locally writes the same records in that terminal. Swagger responses return
`X-Request-ID`; use it to locate all records for a call. Valid incoming IDs (1–64 letters, digits,
underscore or hyphen) are preserved, otherwise a UUID is generated. CORS exposes this header.
Use distinct IDs for unrelated operations. Bodies, query values, credentials and raw error messages
are excluded; unexpected failures include code-file stack locations. No log files are created.

Verify without a database: `npx vitest run tests/request-logging.test.ts tests/core.test.ts tests/health.test.ts tests/docs.test.ts`.
