import express from 'express'
import request from 'supertest'
import { configureTrustedProxies } from './trusted-proxies'

describe('trusted proxy configuration', () => {
  test('ignores forwarded addresses by default and trusts only configured peer networks', async () => {
    const app = express()
    configureTrustedProxies(app, undefined)
    app.get('/', (req, res) => res.send(req.ip))
    const direct = await request(app).get('/').set('X-Forwarded-For', '192.0.2.1')
    expect(direct.text).not.toBe('192.0.2.1')
    configureTrustedProxies(app, '127.0.0.1/32, ::1/128')
    const forwarded = await request(app).get('/').set('X-Forwarded-For', '192.0.2.1')
    expect(forwarded.text).toBe('192.0.2.1')
    const spoofed = await request(app).get('/').set('X-Forwarded-For', '198.51.100.1, 192.0.2.1')
    expect(spoofed.text).toBe('192.0.2.1')
  })

  test.each(['true', '1', '0.0.0.0/0', '::/0', 'invalid', '127.0.0.1/33', '127.0.0.1,,::1'])('rejects unsafe or invalid proxy configuration %s', value => {
    expect(() => configureTrustedProxies(express(), value)).toThrow()
  })
})
