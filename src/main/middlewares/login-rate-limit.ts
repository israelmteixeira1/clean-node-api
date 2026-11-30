import { RequestHandler } from 'express'
import { isIP } from 'net'

const normalizeIp = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  let address = value
  const bracketed = /^\[([^\]]+)\]:(\d+)$/.exec(value)
  const ipv4WithPort = /^(\d+\.\d+\.\d+\.\d+):(\d+)$/.exec(value)
  const withPort = bracketed || ipv4WithPort
  if (withPort) {
    if (Number(withPort[2]) > 65535) return undefined
    address = withPort[1]
    if (bracketed && isIP(address) !== 6) return undefined
  }
  const version = isIP(address)
  if (version === 4) return address
  if (version !== 6 || address.includes('%')) return undefined
  // WHATWG URL serializes equivalent IPv6 spellings to the same address.
  const canonical = new URL(`http://[${address}]/`).hostname.slice(1, -1)
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical)
  if (mapped) {
    const high = parseInt(mapped[1], 16)
    const low = parseInt(mapped[2], 16)
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`
  }
  const halves = canonical.split('::')
  const left = halves[0] ? halves[0].split(':') : []
  const right = halves[1] ? halves[1].split(':') : []
  const groups = halves.length === 2
    ? [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
    : left
  return `ipv6:${groups.slice(0, 4).map(group => parseInt(group, 16).toString(16)).join(':')}`
}

// Per-process, per-IP fixed window. Multiple instances do not share counters.
// Express's default trust proxy=false uses the direct peer; configure trusted
// proxies explicitly at deployment or clients behind a proxy share one limit.
export const makeLoginRateLimit = (): RequestHandler => {
  const windowMs = 15 * 60 * 1000
  const maxEntries = 10000
  const attempts = new Map<string, { count: number, expires: number }>()
  let lastSweep = -Infinity
  return (req, res, next) => {
    const now = Date.now()
    const ip = normalizeIp(req.ip)
    if (!ip) {
      res.status(400).json({ error: 'Invalid client IP' })
      return
    }
    let entry = attempts.get(ip)
    if (!entry || entry.expires <= now) {
      if (!entry && attempts.size >= maxEntries) {
        if (now - lastSweep >= 1000 || now < lastSweep) {
          lastSweep = now
          for (const [key, value] of attempts) {
            if (value.expires <= now) attempts.delete(key)
          }
        }
        if (attempts.size >= maxEntries) {
          // Retry after the next permitted capacity sweep.
          res.set('Retry-After', '1')
          res.status(429).json({ error: 'Too many requests' })
          return
        }
      }
      entry = { count: 0, expires: now + windowMs }
      attempts.set(ip, entry)
    }
    if (entry.count >= 10) {
      res.set('Retry-After', String(Math.max(1, Math.ceil((entry.expires - now) / 1000))))
      res.status(429).json({ error: 'Too many requests' })
      return
    }
    entry.count++
    next()
  }
}
