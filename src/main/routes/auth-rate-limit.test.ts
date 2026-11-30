import request from 'supertest'
import app from '../config/app'

describe('authentication rate limiting', () => {
  test('limits repeated login requests and returns retry guidance', async () => {
    for (let i = 0; i < 10; i++) {
      await request(app).post('/api/login').send({}).expect(400)
    }
    const response = await request(app).post('/api/login').send({}).expect(429)
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0)
    await request(app).post('/api/signup').send({}).expect(400)
  })
})
