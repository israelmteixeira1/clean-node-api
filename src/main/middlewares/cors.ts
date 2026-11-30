import { Request, Response, NextFunction } from 'express'

const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']
const headers = ['Content-Type', 'Authorization', 'X-Access-Token']

export const cors = (req: Request, res: Response, next: NextFunction): void => {
  res.vary('Origin')
  const origin = req.get('Origin')
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '').split(',').map(value => value.trim())
  const allowed = !!origin && origin !== 'null' && origin !== '*' && allowedOrigins.includes(origin)
  const requestedMethod = req.get('Access-Control-Request-Method')

  if (req.method === 'OPTIONS' && origin && requestedMethod) {
    res.vary('Access-Control-Request-Method')
    res.vary('Access-Control-Request-Headers')
    const requestedHeaders = (req.get('Access-Control-Request-Headers') || '')
      .split(',').map(value => value.trim().toLowerCase()).filter(Boolean)
    const allowedHeaders = headers.map(value => value.toLowerCase())
    if (!allowed || !methods.includes(requestedMethod) || !requestedHeaders.every(value => allowedHeaders.includes(value))) {
      res.status(403).end()
      return
    }
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Access-Control-Allow-Methods', methods.join(', '))
    res.set('Access-Control-Allow-Headers', headers.join(', '))
    res.status(204).end()
    return
  }
  if (allowed && methods.includes(req.method)) res.set('Access-Control-Allow-Origin', origin as string)
  next()
}
