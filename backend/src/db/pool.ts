import pg from 'pg'
import { env } from '../config/env.js'

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  // The shared Supabase session pool has 15 slots; queue queries locally instead of exhausting it.
  max: env.DATABASE_POOL_MAX,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 10000,
  options: '-c timezone=Asia/Ho_Chi_Minh',
})

export type Queryable = Pick<pg.PoolClient, 'query'>
