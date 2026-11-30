import express from 'express'
import request from 'supertest'
import { makeLoginRateLimit } from './login-rate-limit'

describe('login rate limit', () => {
  test('rejects invalid resolved IPs instead of trusting the socket or headers', () => {
    const middleware = makeLoginRateLimit()
    const next = jest.fn()
    const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
    for (const ip of [undefined, '', 'unknown', '999.1.1.1', '192.0.2.1, 198.51.100.1', '192.0.2.1:99999']) {
      middleware({ ip, socket: { remoteAddress: '192.0.2.1' }, headers: { 'x-forwarded-for': '198.51.100.1' } } as any, res, next)
    }
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledTimes(6)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  test('shares one quota across equivalent IPv6 representations and ports', () => {
    const middleware = makeLoginRateLimit()
    const next = jest.fn()
    const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
    for (let i = 0; i < 10; i++) middleware({ ip: '[2001:DB8:0:0:0:0:0:1]:443', socket: {} } as any, res, next)
    middleware({ ip: '2001:db8::1', socket: {} } as any, res, next)
    expect(next).toHaveBeenCalledTimes(10)
    expect(res.status).toHaveBeenCalledWith(429)
  })
  test('groups IPv6 addresses by /64 while isolating adjacent prefixes', () => {
    const middleware = makeLoginRateLimit()
    const next = jest.fn()
    const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
    for (let i = 0; i < 10; i++) middleware({ ip: `2001:db8:0:1::${i + 1}` } as any, res, next)
    middleware({ ip: '[2001:0DB8:0000:0001:ffff:ffff:ffff:ffff]:1234' } as any, res, next)
    expect(next).toHaveBeenCalledTimes(10)
    expect(res.status).toHaveBeenCalledWith(429)
    middleware({ ip: '2001:db8:0:2::1' } as any, res, next)
    middleware({ ip: '2001:db8::1' } as any, res, next)
    expect(next).toHaveBeenCalledTimes(12)
  })

  test('shares IPv4 and mapped IPv6 quotas even with ports', () => {
    const middleware = makeLoginRateLimit()
    const next = jest.fn()
    const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
    for (let i = 0; i < 10; i++) middleware({ ip: `192.0.2.1:${1000 + i}` } as any, res, next)
    middleware({ ip: '::ffff:192.0.2.1' } as any, res, next)
    expect(next).toHaveBeenCalledTimes(10)
    expect(res.status).toHaveBeenCalledWith(429)
  })

  test('honors the first untrusted hop in a multi-proxy chain', async () => {
    const app = express()
    app.set('trust proxy', ['127.0.0.1/32', '::1/128', '10.0.0.0/8'])
    app.post('/login', makeLoginRateLimit(), (_req, res) => res.sendStatus(204))
    for (let i = 0; i < 10; i++) await request(app).post('/login').set('X-Forwarded-For', `198.51.100.${i + 1}, 192.0.2.1, 10.1.1.1`).expect(204)
    await request(app).post('/login').set('X-Forwarded-For', '203.0.113.1, 192.0.2.1, 10.1.1.1').expect(429)
    await request(app).post('/login').set('X-Forwarded-For', '198.51.100.1, 192.0.2.2, 10.1.1.1').expect(204)
    await request(app).post('/login').set('X-Forwarded-For', 'invalid, 10.1.1.1').expect(400)
  })

  test('rejects new clients at capacity and admits them after expiration', () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000000)
    try {
      const middleware = makeLoginRateLimit()
      const next = jest.fn()
      const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
      const hit = (ip: string): void => { middleware({ ip, socket: {} } as any, res, next) }
      const client = (i: number): string => `10.${Math.floor(i / 65536)}.${Math.floor(i / 256) % 256}.${i % 256}`
      for (let i = 0; i < 10000; i++) hit(client(i))
      for (let i = 0; i < 12; i++) hit('192.0.2.1')
      expect(next).toHaveBeenCalledTimes(10000)
      expect(res.status).toHaveBeenCalledTimes(12)
      expect(res.status).toHaveBeenCalledWith(429)
      expect(res.set).toHaveBeenCalledWith('Retry-After', expect.any(String))
      for (let i = 0; i < 10; i++) hit(client(0))
      expect(next).toHaveBeenCalledTimes(10009)
      clock.mockReturnValue(1000000 + 15 * 60 * 1000)
      hit('192.0.2.1')
      expect(next).toHaveBeenCalledTimes(10010)
    } finally {
      clock.mockRestore()
    }
  })
  test('bounds repeated cleanup work while full', () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000000)
    const iterator = jest.spyOn(Map.prototype, Symbol.iterator)
    try {
      const middleware = makeLoginRateLimit()
      const next = jest.fn()
      const res: any = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() }
      const hit = (ip: string): void => { middleware({ ip, socket: {} } as any, res, next) }
      for (let i = 0; i < 10000; i++) hit(`10.0.${Math.floor(i / 256)}.${i % 256}`)
      iterator.mockClear()
      hit('192.0.2.1')
      hit('192.0.2.2')
      expect(iterator).toHaveBeenCalledTimes(1)
    } finally {
      iterator.mockRestore()
      clock.mockRestore()
    }
  })
  test('isolates clients and allows requests again after the window', async () => {
    const clock = jest.spyOn(Date, 'now').mockReturnValue(1000000)
    try {
      const app = express()
      app.set('trust proxy', ['127.0.0.1/32', '::1/128'])
      app.post('/login', makeLoginRateLimit(), (_req, res) => res.sendStatus(204))
      for (let i = 0; i < 10; i++) await request(app).post('/login').set('X-Forwarded-For', '192.0.2.1').expect(204)
      await request(app).post('/login').set('X-Forwarded-For', '192.0.2.1').expect(429)
      await request(app).post('/login').set('X-Forwarded-For', '192.0.2.2').expect(204)
      clock.mockReturnValue(1000000 + 15 * 60 * 1000)
      await request(app).post('/login').set('X-Forwarded-For', '192.0.2.1').expect(204)
    } finally {
      clock.mockRestore()
    }
  })
})
