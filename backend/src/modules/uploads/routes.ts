import { Router } from 'express'
import { auth } from '../../middleware/auth.js'
import { readFile } from './service.js'

export const filesRouter = Router()

filesRouter.get('/*path', auth, async (req, res) => {
  const segments = req.params.path as unknown as string[]
  const [bucket, ...rest] = segments
  const { bytes, mime } = await readFile(req.user!, bucket, rest.join('/'))
  res.setHeader('Content-Type', mime)
  res.send(bytes)
})
