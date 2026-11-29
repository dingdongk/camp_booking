import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'
import './styles/index.css'
import { router } from './router'
import { installErrorLogging, reportRuntimeError } from './utils/logger'

const disposeLogging = installErrorLogging()
if (import.meta.hot) import.meta.hot.dispose(disposeLogging)

createRoot(document.getElementById('root')!, {
  onUncaughtError: (error) => {
    reportRuntimeError('react.uncaught_error', error)
    // Preserve the browser's usual uncaught-error reporting.
    window.reportError(error)
  },
  onCaughtError: (error) => reportRuntimeError('react.caught_error', error),
  onRecoverableError: (error) => reportRuntimeError('react.recoverable_error', error),
}).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
