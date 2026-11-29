import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import swaggerUi from 'swagger-ui-express'
import { env } from './config/env.js'
import { openApiDocument } from './docs/openapi.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'
import { requestLogger } from './middleware/requestLogger.js'
import { toolsRouter } from './modules/tools/routes.js'
import { apiRouter } from './routes.js'

export const app = express()
app.use(requestLogger)

// Served before helmet(): swagger-ui-express's page needs inline script/style, which helmet's
// default CSP blocks, and nothing else here needs protecting.
app.get('/api/docs.json', (_req, res) => res.json(openApiDocument))
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument))

app.use(helmet())
app.use(cors({ origin: env.CORS_ORIGIN, exposedHeaders: ['X-Request-ID'] }))
// Raised from Express's ~100kb default: owner campsite saves embed new photos as base64 directly
// in this JSON body (up to 10 photos x 5MB each before base64's ~37% overhead).
app.use(express.json({ limit: '30mb' }))

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

// AI Built-in Tool Catalog (BR-AI-06): a static TOOL_API_TOKEN, not a user JWT - kept off
// '/api/v1' so it never goes through CORS/the public Swagger doc and is never reachable
// from the frontend.
app.use('/internal/tools', toolsRouter)

app.use('/api/v1', apiRouter)
app.use(notFound)
app.use(errorHandler)
