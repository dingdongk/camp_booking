# frontend

React + TypeScript + Vite + Tailwind CSS v4 SPA (Public, Camper, Owner, Admin areas).

```powershell
npm install
npm run dev     # http://localhost:5173
npm run build
```

The frontend only calls the backend's REST API (`VITE_API_URL`, default `/api/v1` via the dev proxy in `vite.config.ts`) — it has no Supabase key of its own. Login, uploads and everything else go through the backend; see `.claude/todolist/wp03-frontend-auth-api.md`.

## Browser logs

Open DevTools → Console and enable Info/Warn/Error. API calls (including login, refresh and logout)
emit JSON `request.started`, `request.completed`, or `request.failed` records with requestId,
attemptId, method, path, status and durationMs. Browser duration measures fetch until response headers.
Automatic API retries keep the operation requestId and have distinct attemptId values.
The refresh request has its own requestId. HTTP failures remain responses; network failures retain
the existing toast/error handling. No bodies, query values, credentials or error messages are logged.

Unhandled browser errors/rejections and React root errors emit sanitized runtime events with code
locations. Error-boundary failures are reported through React callbacks; router-handled failures
may be displayed by the router instead. Logging listeners are cleaned up on hot reload.

In DevTools → Network, inspect `X-Request-ID` on the request/response. Filter the Console and
`docker compose logs backend` by that ID to connect browser and server records. Browser logs
remain in the browser; `docker compose logs frontend` shows Vite/server output only.
Chat is currently mocked, so no end-to-end chat/Vertex trace is claimed.

Run `node --test tests/logging.test.ts` with Node 22.18+ (native TypeScript stripping),
plus `npm run build` and `npm run lint`.
