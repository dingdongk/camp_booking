import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'
import './styles/index.css'
import { routes } from './router'
import { refresh } from './auth/session'
import { installErrorLogging, reportRuntimeError } from './utils/logger'

const disposeLogging = installErrorLogging()
if (import.meta.hot) import.meta.hot.dispose(disposeLogging)

const SESSION_BOOTSTRAP_TIMEOUT_MS = 5000

async function bootstrap() {
  await Promise.race([refresh(), new Promise((resolve) => setTimeout(resolve, SESSION_BOOTSTRAP_TIMEOUT_MS))])

  const router = createBrowserRouter(routes)
  createRoot(document.getElementById('root')!, {
    onUncaughtError: (error) => {
      reportRuntimeError('react.uncaught_error', error)
      window.reportError(error)
    },
    onCaughtError: (error) => reportRuntimeError('react.caught_error', error),
    onRecoverableError: (error) => reportRuntimeError('react.recoverable_error', error),
  }).render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  )
}

void bootstrap()
