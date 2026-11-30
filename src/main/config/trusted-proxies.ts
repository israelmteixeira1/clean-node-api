import { Express } from 'express'
import { isIP } from 'net'

// Only explicit IPs and CIDRs are accepted; never enable blanket trust.
export const configureTrustedProxies = (app: Express, value: string | undefined): void => {
  if (value === undefined || value === '') {
    app.set('trust proxy', false)
    return
  }
  const networks = value.split(',').map(part => part.trim())
  for (const network of networks) {
    const parts = network.split('/')
    const family = isIP(parts[0])
    const prefix = parts[1]
    if (!family || parts.length > 2 || (prefix !== undefined &&
      (!/^[0-9]+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (family === 4 ? 32 : 128)))) {
      throw new Error('TRUSTED_PROXIES must contain explicit IP addresses or nonzero CIDRs')
    }
  }
  app.set('trust proxy', networks)
}
