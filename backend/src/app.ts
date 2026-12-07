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

app.get('/api/docs.json', (_req, res) => res.json(openApiDocument))
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument))

app.use(helmet())
app.use(cors({ origin: env.CORS_ORIGIN, exposedHeaders: ['X-Request-ID'] }))
app.use(express.json({ limit: '30mb' }))

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

app.use('/internal/tools', toolsRouter)

app.use('/api/v1', apiRouter)
app.use(notFound)
app.use(errorHandler)
