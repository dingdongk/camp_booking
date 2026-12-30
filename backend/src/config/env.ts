import { z } from 'zod'

try { process.loadEnvFile() } catch {}

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(10).default(3),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  SUPABASE_JWKS_URL: z.string().optional(),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  COOKIE_SECURE: z.coerce.boolean().default(false),
  AI_SERVICE_URL: z.string().optional(),
  AI_SERVICE_TOKEN: z.string().optional(),
  TOOL_API_TOKEN: z.string().optional(),
  SEARCH_CHUNK_MAX_CHARS: z.coerce.number().default(1200),
  CHAT_HISTORY_MAX_MESSAGES: z.coerce.number().default(20),
})

export const env = schema.parse(process.env)