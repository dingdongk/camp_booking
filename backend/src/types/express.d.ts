import 'express'

declare module 'express-serve-static-core' {
  interface Request {
    requestId?: string
    user?: { id: string; role: 'camper' | 'owner' | 'admin'; status: 'active' | 'suspended'; fullName: string }
  }
}
