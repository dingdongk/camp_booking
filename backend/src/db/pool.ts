import pg from 'pg'
import { env } from '../config/env.js'

// The database already defaults to Vietnam time; the startup option keeps it true where the
// migration user could not change the database default (hosted Supabase), without an extra query.
export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  options: '-c timezone=Asia/Ho_Chi_Minh',
})

export type Queryable = Pick<pg.PoolClient, 'query'>
