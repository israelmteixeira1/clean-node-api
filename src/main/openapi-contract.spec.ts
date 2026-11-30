import { readFileSync } from 'fs'
import { resolve } from 'path'
import request from 'supertest'
import { ObjectId } from 'mongodb'
import express, { Router } from 'express'
import setupMiddlewares from './config/middlewares'
import loginRoutes from './routes/login-routes'
import surveyRoutes from './routes/survey-routes'
import { MongoHelper } from '../infra/db/mongodb/helpers/mongo-helper'

// Mount the same middleware and route modules as the application, without its
// filesystem route discovery (which also attempts to import *.spec.ts files).
const makeApp = (): express.Express => {
  const app = express()
  const router = Router()
  setupMiddlewares(app)
  loginRoutes(router)
  surveyRoutes(router)
  app.use('/api', router)
  return app
}

const spec = JSON.parse(readFileSync(resolve(process.cwd(), 'docs/openapi.json'), 'utf8'))
const dereference = (node: any): any => node.$ref
  ? node.$ref.slice(2).split('/').reduce((value, key) => value[key], spec)
  : node

// Validate response bodies against the subset of OpenAPI schemas used by this contract.
const matchesSchema = (value: any, schema: any): void => {
  schema = dereference(schema)
  if (schema.type === 'object') {
    expect(value).not.toBeNull()
    expect(typeof value).toBe('object')
    expect(Array.isArray(value)).toBe(false)
    for (const key of schema.required || []) expect(value).toHaveProperty(key)
    for (const [key, property] of Object.entries(schema.properties || {})) {
      if (value[key] !== undefined) matchesSchema(value[key], property)
    }
  } else if (schema.type === 'array') {
    expect(Array.isArray(value)).toBe(true)
    value.forEach(item => matchesSchema(item, schema.items))
  } else if (schema.type === 'integer') {
    expect(Number.isInteger(value)).toBe(true)
  } else if (schema.type) expect(typeof value).toBe(schema.type)
}

const checkResponse = (path: string, method: string, response: request.Response): void => {
  const documented = spec.paths[path][method].responses[String(response.status)]
  expect(documented).toBeDefined()
  const definition = dereference(documented)
  if (definition.content) {
    expect(response.headers['content-type']).toMatch(/application\/json/)
    matchesSchema(response.body, definition.content['application/json'].schema)
  } else expect(response.text).toBe('')
}

describe('OpenAPI contract against HTTP and MongoDB', () => {
  let app: express.Express
  beforeAll(async () => { await MongoHelper.connect(process.env.MONGO_URL!) })
  afterAll(async () => { await MongoHelper.disconnect() })
  beforeEach(async () => {
    app = makeApp()
    for (const name of ['accounts', 'surveys', 'surveyResponses']) {
      await (await MongoHelper.getCollection(name)).deleteMany({})
    }
  })

  test('documents every public operation and its access requirements', () => {
    expect(spec.openapi).toMatch(/^3\.0\./)
    expect(spec.servers[0].url).toBe('http://localhost:5050/api')
    expect(spec.components.securitySchemes.accessToken).toEqual({ type: 'apiKey', in: 'header', name: 'x-access-token' })
    for (const [path, methods] of Object.entries({ '/signup': ['post'], '/login': ['post'], '/surveys': ['get', 'post'], '/surveys/{id}/result': ['get', 'put'] })) {
      for (const method of methods) {
        expect(spec.paths[path][method].security).toEqual(path === '/signup' || path === '/login' ? [] : [{ accessToken: [] }])
      }
    }
  })

  test('HTTP success and error responses match the documented operations', async () => {
    const signup = { name: 'Contract', email: 'contract@example.com', password: 'validPass1', passwordConfirmation: 'validPass1' }
    let response = await request(app).post('/api/signup').send(signup).expect(200)
    checkResponse('/signup', 'post', response)
    response = await request(app).post('/api/signup').send(signup).expect(403)
    checkResponse('/signup', 'post', response)
    response = await request(app).post('/api/signup').send({ ...signup, password: 'short', passwordConfirmation: 'short' }).expect(400)
    checkResponse('/signup', 'post', response)
    response = await request(app).post('/api/login').send({ email: signup.email, password: 'wrong' }).expect(401)
    checkResponse('/login', 'post', response)
    response = await request(app).post('/api/login').send({ email: signup.email, password: signup.password }).expect(200)
    checkResponse('/login', 'post', response)
    let token = response.body.accessToken
    response = await request(app).get('/api/surveys').expect(403)
    checkResponse('/surveys', 'get', response)
    response = await request(app).post('/api/surveys').set('x-access-token', token).send({}).expect(403)
    checkResponse('/surveys', 'post', response)
    await (await MongoHelper.getCollection('accounts')).updateOne({ email: signup.email }, { $set: { role: 'admin' } })
    response = await request(app).post('/api/login').send({ email: signup.email, password: signup.password }).expect(200)
    token = response.body.accessToken
    response = await request(app).post('/api/surveys').set('x-access-token', token).send({ question: 'Choose', answers: [{ answer: 'A' }, { answer: 'B' }] }).expect(204)
    checkResponse('/surveys', 'post', response)
    response = await request(app).get('/api/surveys').set('x-access-token', token).expect(200)
    checkResponse('/surveys', 'get', response)
    expect(response.body).toHaveLength(1)
    const id = response.body[0].id
    response = await request(app).get('/api/surveys?page=0').set('x-access-token', token).expect(400)
    checkResponse('/surveys', 'get', response)
    const path = '/surveys/{id}/result'
    response = await request(app).get(`/api/surveys/${id}/result`).set('x-access-token', token).expect(200)
    checkResponse(path, 'get', response)
    response = await request(app).put(`/api/surveys/${id}/result`).set('x-access-token', token).send({ answer: 'A' }).expect(200)
    checkResponse(path, 'put', response)
    expect(response.body.total).toBe(1)
    response = await request(app).put(`/api/surveys/${id}/result`).set('x-access-token', token).send({ answer: 'unknown' }).expect(400)
    checkResponse(path, 'put', response)
    response = await request(app).get(`/api/surveys/${new ObjectId().toString()}/result`).set('x-access-token', token).expect(404)
    checkResponse(path, 'get', response)
    await (await MongoHelper.getCollection('surveys')).updateOne({ _id: new ObjectId(id) }, { $set: { answers: [{ answer: 'A' }, { answer: 'A' }] } })
    response = await request(app).get(`/api/surveys/${id}/result`).set('x-access-token', token).expect(409)
    checkResponse(path, 'get', response)
  })

  test('documents the login rate limit response and retry header observed over HTTP', async () => {
    let response: request.Response
    for (let i = 0; i < 11; i++) response = await request(app).post('/api/login').send({ email: 'nobody@example.com', password: 'wrong' })
    expect(response!.status).toBe(429)
    checkResponse('/login', 'post', response!)
    expect(response!.headers['retry-after']).toMatch(/^\d+$/)
    expect(dereference(spec.paths['/login'].post.responses['429']).headers['Retry-After']).toBeDefined()
  })
})
