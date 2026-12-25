import type { PoolClient } from 'pg'
import { pool } from './pool.js'

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('begin')
    const result = await fn(client)
    await client.query('commit')
    return result
  } catch (err) {
    await client.query('rollback').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

// Runs fn as this user: RLS policies and triggers see auth.uid() = userId.
export function asUser<T>(
  userId: string,
  fn: (client: PoolClient) => Promise<T>,
  after?: (client: PoolClient, result: T) => Promise<void>,
): Promise<T> {
  return withTransaction(async (client) => {
    await client.query('set local role authenticated')
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ])
    const result = await fn(client)
    if (after) {
      // Backend-only follow-up after the user's RLS-checked writes, in the same transaction.
      await client.query('reset role')
      await client.query("select set_config('request.jwt.claims', '{}', true)")
      await after(client, result)
    }
    return result
  })
}
