import request from 'supertest'
import app from '../config/app'

describe('CORS middleware', () => {
  const previous = process.env.CORS_ALLOWED_ORIGINS

  beforeAll(() => {
    app.get('/test_cors', (req, res) => res.status(200).json({ ok: true }))
    app.options('/test_cors', (req, res) => res.status(200).json({ options: true }))
  })

  afterEach(() => {
    if (previous === undefined) delete process.env.CORS_ALLOWED_ORIGINS
    else process.env.CORS_ALLOWED_ORIGINS = previous
  })

  test('allows only exact origins from the comma-separated configuration', async () => {
    process.env.CORS_ALLOWED_ORIGINS = ' https://first.example, https://second.example '
    const allowed = await request(app).get('/test_cors').set('Origin', 'https://second.example').expect(200)
    expect(allowed.headers['access-control-allow-origin']).toBe('https://second.example')
    expect(allowed.headers.vary).toMatch(/Origin/i)
    const denied = await request(app).get('/test_cors').set('Origin', 'https://second.example.evil').expect(200)
    expect(denied.headers['access-control-allow-origin']).toBeUndefined()
  })

  test('does not treat wildcard or null as allowed origins', async () => {
    process.env.CORS_ALLOWED_ORIGINS = '*, null'
    for (const origin of ['https://example.com', 'null']) {
      const response = await request(app).get('/test_cors').set('Origin', origin).expect(200)
      expect(response.headers['access-control-allow-origin']).toBeUndefined()
    }
  })

  test('answers allowed preflight with explicit methods and headers', async () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://app.example'
    const response = await request(app).options('/test_cors')
      .set('Origin', 'https://app.example')
      .set('Access-Control-Request-Method', 'PUT')
      .set('Access-Control-Request-Headers', 'content-type, X-Access-Token').expect(204)
    expect(response.headers['access-control-allow-origin']).toBe('https://app.example')
    expect(response.headers['access-control-allow-methods']).toBe('GET, HEAD, POST, PUT, PATCH, DELETE')
    expect(response.headers['access-control-allow-headers']).toBe('Content-Type, Authorization, X-Access-Token')
    expect(response.headers['access-control-allow-credentials']).toBeUndefined()
    expect(response.headers.vary).toMatch(/Access-Control-Request-Method/i)
    expect(response.headers.vary).toMatch(/Access-Control-Request-Headers/i)
  })

  test('rejects preflight for disallowed origins, methods, or headers', async () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://app.example'
    for (const [origin, method, headers] of [
      ['https://evil.example', 'GET', 'content-type'],
      ['https://app.example', 'TRACE', 'content-type'],
      ['https://app.example', 'PUT', 'x-evil']
    ]) {
      const response = await request(app).options('/test_cors').set('Origin', origin)
        .set('Access-Control-Request-Method', method).set('Access-Control-Request-Headers', headers).expect(403)
      expect(response.headers['access-control-allow-origin']).toBeUndefined()
    }
  })

  test('passes non-browser requests and ordinary OPTIONS through', async () => {
    delete process.env.CORS_ALLOWED_ORIGINS
    const response = await request(app).get('/test_cors').expect(200)
    expect(response.body).toEqual({ ok: true })
    expect(response.headers['access-control-allow-origin']).toBeUndefined()
    await request(app).options('/test_cors').expect(200)
  })

  test('allows standard methods but rejects unlisted methods in preflight', async () => {
    process.env.CORS_ALLOWED_ORIGINS = 'https://app.example'
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'TRACE']) {
      const response = await request(app).options('/test_cors').set('Origin', 'https://app.example')
        .set('Access-Control-Request-Method', method).expect(method === 'TRACE' ? 403 : 204)
      expect(response.headers['access-control-allow-origin']).toBe(method === 'TRACE' ? undefined : 'https://app.example')
    }
  })

  test('does not allow cross-origin access by default', async () => {
    delete process.env.CORS_ALLOWED_ORIGINS
    const response = await request(app).get('/test_cors').set('Origin', 'https://example.com').expect(200)
    expect(response.headers['access-control-allow-origin']).toBeUndefined()
  })
})
