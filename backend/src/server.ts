import { app } from './app.js'
import { env } from './config/env.js'
import { scheduleCloseFinishedBookings } from './jobs/closeFinishedBookings.js'
import { log } from './utils/logger.js'

app.listen(env.PORT, () => {
  log('info', 'server.started', { port: env.PORT })
})

scheduleCloseFinishedBookings()
