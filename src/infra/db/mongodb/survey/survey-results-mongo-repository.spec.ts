import { ObjectId } from 'mongodb'
import { MongoHelper } from '../helpers/mongo-helper'
import { SurveyMongoRepository } from './survey-mongo-repository'

describe('survey result repository', () => {
  beforeAll(async () => { await MongoHelper.connect(process.env.MONGO_URL!) })
  afterAll(async () => { await MongoHelper.disconnect() })
  beforeEach(async () => {
    await (await MongoHelper.getCollection('surveys')).deleteMany({})
    await (await MongoHelper.getCollection('surveyResponses')).deleteMany({})
  })

  test('upserts one vote per account and aggregates counts by answer', async () => {
    const repository: any = new SurveyMongoRepository()
    await Promise.all(Array.from({ length: 10 }, (_, i) => repository.saveResponse('survey', 'account', i % 2 ? 'A' : 'B')))
    await repository.saveResponse('survey', 'other', 'A')
    const counts = await repository.countResponses('survey')
    expect(counts.reduce((sum, item) => sum + item.count, 0)).toBe(2)
    expect(await (await MongoHelper.getCollection('surveyResponses')).countDocuments({ surveyId: 'survey', accountId: 'account' })).toBe(1)
    expect(counts).toEqual(expect.arrayContaining([expect.objectContaining({ answer: 'A', count: expect.any(Number) })]))
  })

  test('loads survey answers by id, preserving the canonical identifier', async () => {
    const id = (await (await MongoHelper.getCollection('surveys')).insertOne({ question: 'Q', answers: [{ answer: 'A' }] })).insertedId
    const repository: any = new SurveyMongoRepository()
    expect(await repository.loadById(id.toHexString())).toEqual({ id: id.toHexString(), answers: [{ answer: 'A' }] })
    expect(await repository.loadById(new ObjectId().toHexString())).toBeNull()
  })
})
