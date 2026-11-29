import { Router, type Request } from 'express'
import { auth } from '../../middleware/auth.js'
import { validate } from '../../middleware/validate.js'
import { httpError } from '../../utils/errors.js'
import { forgotPasswordBody, loginBody, registerBody, resetPasswordBody } from './schemas.js'
import {
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  forgotPassword,
  login,
  logout,
  refresh,
  refreshCookieOptions,
  register,
  resetPassword,
} from './service.js'

export const authRouter = Router()

// Express only parses incoming cookies with the cookie-parser package; this project skips that
// dependency for one cookie, read straight from the header instead.
function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie
  if (!header) return undefined
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim())
  }
  return undefined
}

function bearerToken(req: Request): string {
  return req.headers.authorization?.match(/^Bearer (.+)$/)?.[1] ?? ''
}

authRouter.post('/login', validate({ body: loginBody }), async (req, res) => {
  const { email, password } = req.body
  const { refreshToken, ...body } = await login(email, password)
  res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions())
  res.json(body)
})

authRouter.post('/register', validate({ body: registerBody }), async (req, res) => {
  await register(req.body)
  res.status(201).json({ ok: true })
})

authRouter.post('/refresh', async (req, res) => {
  const token = readCookie(req, REFRESH_COOKIE)
  if (!token) {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH })
    throw httpError(401, 'unauthorized', 'Please log in.')
  }
  try {
    const { refreshToken, ...body } = await refresh(token)
    res.cookie(REFRESH_COOKIE, refreshToken, refreshCookieOptions())
    res.json(body)
  } catch (err) {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH })
    throw err
  }
})

authRouter.post('/logout', auth, async (req, res) => {
  await logout(bearerToken(req))
  res.clearCookie(REFRESH_COOKIE, { path: REFRESH_COOKIE_PATH })
  res.status(204).end()
})

authRouter.post('/forgot-password', validate({ body: forgotPasswordBody }), async (req, res) => {
  await forgotPassword(req.body.email)
  res.status(200).json({ ok: true })
})

authRouter.post('/reset-password', auth, validate({ body: resetPasswordBody }), async (req, res) => {
  await resetPassword(req.user!.id, req.body.newPassword)
  res.status(204).end()
})
