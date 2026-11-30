import { MongoHelper } from "../../infra/db/mongodb/helpers/mongo-helper"
import { AccountMongoRepository } from '../../infra/db/mongodb/account/account-repository'
import request from "supertest";
import app from '../config/app'
import { Collection } from "mongodb";
import { hash } from "bcrypt";

describe('Login Routes', () => {
  let accountCollection: Collection

  beforeAll(async () => {
    await MongoHelper.connect(process.env.MONGO_URL!)
  })

  afterAll(async () => {
    await MongoHelper.disconnect()
  })

  beforeEach(async () => {
    accountCollection = await MongoHelper.getCollection('accounts')
    await accountCollection.deleteMany({})
  })

  describe('POST /signup', () => {
    test('rejects a password over bcrypt’s 72-byte limit without creating an account', async () => {
      const password = 'é'.repeat(37)
      await request(app).post('/api/signup').send({ name: 'Test', email: 'too-long@example.com', password, passwordConfirmation: password }).expect(400)
      expect(await accountCollection.countDocuments({ email: 'too-long@example.com' })).toBe(0)
    })

    test('returns email in use when the insert collides after the pre-check', async () => {
      const payload = { name: 'Race', email: 'collision@example.com', password: '12345678', passwordConfirmation: '12345678' }
      await accountCollection.insertOne({ name: 'Existing', email: payload.email, password: 'existing' })
      const spy = jest.spyOn(AccountMongoRepository.prototype, 'loadByEmail').mockResolvedValueOnce(null)
      try {
        const response = await request(app).post('/api/signup').send(payload)
        expect(response.status).toBe(403)
        expect(response.body.error).toMatch(/email/i)
        expect(await accountCollection.countDocuments({ email: payload.email })).toBe(1)
        expect(spy).toHaveBeenCalled()
      } finally {
        spy.mockRestore()
      }
    })

    test('concurrent signups create one account and reject the others as email in use', async () => {
      const payload = { name: 'Race', email: 'race@example.com', password: '12345678', passwordConfirmation: '12345678' }
      const responses = await Promise.all(Array.from({ length: 6 }, () => request(app).post('/api/signup').send(payload)))
      expect(responses.map(response => response.status).sort()).toEqual([200, 403, 403, 403, 403, 403])
      expect(await accountCollection.countDocuments({ email: payload.email })).toBe(1)
    })

    test('Should return 200 on signup', async () => {
      await request(app)
        .post('/api/signup')
        .send({
          name: 'Israel',
          email: 'israel@accon.com.br',
          password: '12345678',
          passwordConfirmation: '12345678'
        })
        .expect(200)
    })
  })

  describe('POST /login', () => {
    test('authenticates a legacy password longer than 72 bytes', async () => {
      const legacy = 'é'.repeat(37)
      const password = await hash(legacy, 12)
      await accountCollection.insertOne({ name: 'Legacy', email: 'long@example.com', password })
      await request(app).post('/api/login').send({ email: 'long@example.com', password: legacy }).expect(200)
      // bcrypt cannot distinguish suffixes beyond its first 72 UTF-8 bytes.
      await request(app).post('/api/login').send({ email: 'long@example.com', password: 'é'.repeat(36) + 'different' }).expect(200)
    })

    test('Should return 200 on login', async () => {
      const password = await hash('123', 12)
      
      await accountCollection.insertOne({
        name: 'Israel',
        email: 'israel@accon.com.br',
        password
      })

      await request(app)
        .post('/api/login')
        .send({
          email: 'israel@accon.com.br',
          password: '123'
        })
        .expect(200)
    })

    test('authenticates a legacy password consisting only of spaces without changing it', async () => {
      const password = await hash('   ', 12)
      await accountCollection.insertOne({ name: 'Legacy', email: 'legacy@example.com', password })
      await request(app).post('/api/login').send({ email: 'legacy@example.com', password: '   ' }).expect(200)
      await request(app).post('/api/login').send({ email: 'legacy@example.com', password: '  ' }).expect(401)
    })

    test('Should return 401 on login', async () => {
      await request(app)
        .post('/api/login')
        .send({
          email: 'israel@accon.com.br',
          password: '123'
        })
        .expect(401)
    })
  })
})