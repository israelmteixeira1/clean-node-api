import { Collection } from "mongodb"
import { MongoHelper } from "../helpers/mongo-helper"
import { SurveyMongoRepository } from "./survey-mongo-repository"

describe('Account Mongo Repository', () => {
  let surveyCollection: Collection

  beforeAll(async () => {
    await MongoHelper.connect(process.env.MONGO_URL!)
  })

  afterAll(async () => {
    await MongoHelper.disconnect()
  })

  beforeEach(async () => {
    surveyCollection = await MongoHelper.getCollection('surveys')
    await surveyCollection.deleteMany({})
  })

  const makeSut = (): SurveyMongoRepository => {
    return new SurveyMongoRepository()
  }

  test('loads a page in insertion order with mapped ids', async () => {
    const inserted = await surveyCollection.insertMany([
      { question: 'first', answers: [] },
      { question: 'second', answers: [] },
      { question: 'third', answers: [] }
    ])

    const sut = makeSut()
    const surveys = await sut.loadPage(1, 1)

    expect(surveys).toEqual([{ id: inserted.insertedIds[1], question: 'second', answers: [] }])
  })

  test('Should add a survey on success', async () => {
    const sut = makeSut()
    await sut.add({
        question: "any_question",
        answers: [{
            image: 'any_image',
            answer: 'any_answer'
        }, {
            answer: 'other_answer'
        }]
    })

    const survey = await surveyCollection.findOne({ question: 'any_question' })
    expect(survey).toBeTruthy()
  })
})