import { MongoClient, Collection } from 'mongodb'
import { MongoHelper as sut } from "./mongo-helper"

describe('Mongo Helper', () => {
  beforeAll(async () => {
    await sut.connect(process.env.MONGO_URL)
  })

  afterAll(async () => {
    await sut.disconnect()
  })

  test('refuses to start with existing duplicate emails without deleting accounts', async () => {
    const originalUri = sut.uri
    const url = new URL(process.env.MONGO_URL!)
    url.pathname = `/unique_email_test_${Date.now()}`
    const uri = url.toString()
    const client = await MongoClient.connect(uri)
    try {
      const accounts = client.db().collection('accounts')
      await accounts.insertMany([{ email: 'duplicate@example.com' }, { email: 'duplicate@example.com' }])
      let failure: Error
      try {
        await sut.connect(uri)
      } catch (error) {
        failure = error
      }
      expect(failure).toBeInstanceOf(Error)
      expect(failure.message).toMatch(/accounts.*email/i)
      expect(require('util').inspect(failure)).not.toContain('duplicate@example.com')
      expect(failure.stack).not.toContain('duplicate@example.com')
      expect(await accounts.countDocuments({ email: 'duplicate@example.com' })).toBe(2)
    } finally {
      sut.uri = originalUri
      await client.db().dropDatabase()
      await client.close()
    }
  })

  test('propagates unrelated account index failures unchanged', async () => {
    const originalUri = sut.uri
    const failure = Object.assign(new Error('permission denied'), { code: 13 })
    const spy = jest.spyOn(Collection.prototype, 'createIndex')
    ;(spy as jest.Mock).mockRejectedValueOnce(failure)
    try {
      await expect(sut.connect(process.env.MONGO_URL)).rejects.toBe(failure)
    } finally {
      spy.mockRestore()
      sut.uri = originalUri
    }
  })

  test('propagates duplicate failures from the survey index unchanged', async () => {
    const originalUri = sut.uri
    const failure = Object.assign(new Error('survey duplicate'), { code: 11000 })
    const spy = jest.spyOn(Collection.prototype, 'createIndex')
    ;(spy as jest.Mock).mockResolvedValueOnce('email_1').mockRejectedValueOnce(failure)
    try {
      await expect(sut.connect(process.env.MONGO_URL)).rejects.toBe(failure)
    } finally {
      spy.mockRestore()
      sut.uri = originalUri
    }
  })

  test('Should reconnect if mongodb is down', async () => {
    let accountCollection = await sut.getCollection('accounts')
    expect(accountCollection).toBeTruthy()
    await sut.disconnect()
    accountCollection = await sut.getCollection('accounts')
    expect(accountCollection).toBeTruthy()
  })
})