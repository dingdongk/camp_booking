import pg from 'pg'
import { env } from '../config/env.js'

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  options: '-c timezone=Asia/Ho_Chi_Minh',
})

export type Queryable = Pick<pg.PoolClient, 'query'>
