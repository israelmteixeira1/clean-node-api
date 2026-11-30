import express from 'express'
import request from 'supertest'
import { adaptRoute } from './express-route-adapter'

describe('Express route adapter', () => {
  test('returns an error message for a 400 response', async () => {
    const app = express()
    app.get('/', adaptRoute({
      handle: async () => ({ statusCode: 400, body: new Error('invalid request') })
    }))

    await request(app).get('/').expect(400, { error: 'invalid request' })
  })

  test.each([401, 403, 500])('returns an error message for a %i response', async (statusCode) => {
    const app = express()
    app.get('/', adaptRoute({
      handle: async () => ({ statusCode, body: new Error(`error ${statusCode}`) })
    }))

    await request(app).get('/').expect(statusCode, { error: `error ${statusCode}` })
  })

  test.each([200, 201, 299])('preserves the body for a %i response', async (statusCode) => {
    const app = express()
    const body = { data: 'value', message: 'not an error' }
    app.get('/', adaptRoute({ handle: async () => ({ statusCode, body }) }))

    await request(app).get('/').expect(statusCode, body)
  })

  test('preserves a 204 no-content response', async () => {
    const app = express()
    app.get('/', adaptRoute({ handle: async () => ({ statusCode: 204, body: null }) }))

    const response = await request(app).get('/').expect(204)
    expect(response.text).toBe('')
  })
})
