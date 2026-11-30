import { AddSurveyModel, AddSurveyRepository } from "../../../../data/usecase/add-survey/db-add-survey-protocols";
import { MongoHelper } from "../helpers/mongo-helper";
import { ObjectId } from 'mongodb'
import { SurveyRepository } from '../../../../data/protocols/survey-repository'

export class SurveyMongoRepository implements AddSurveyRepository, SurveyRepository {
  isValidId(id: string): boolean {
    return ObjectId.isValid(id)
  }
  async loadById(id: string): Promise<{ id: string, answers: Array<{ answer: string }> } | null> {
    const survey = await (await MongoHelper.getCollection('surveys')).findOne({ _id: new ObjectId(id) })
    return survey ? { id: survey._id.toString(), answers: survey.answers } : null
  }
  async saveResponse(surveyId: string, accountId: string, answer: string): Promise<void> {
    const responses = await MongoHelper.getCollection('surveyResponses')
    const filter = { surveyId, accountId }
    const update = { $set: { answer } }
    try {
      await responses.updateOne(filter, update, { upsert: true })
    } catch (error) {
      if (error.code !== 11000 || error.keyPattern?.surveyId !== 1 || error.keyPattern?.accountId !== 1) throw error
      await responses.updateOne(filter, update)
    }
  }

  async countResponses(surveyId: string): Promise<Array<{ answer: string, count: number }>> {
    const responses = await MongoHelper.getCollection('surveyResponses')
    const counts = await responses.aggregate([
      { $match: { surveyId } },
      { $group: { _id: '$answer', count: { $sum: 1 } } }
    ]).toArray()
    return counts.map(item => ({ answer: item._id, count: item.count }))
  }

  async loadPage(skip: number, limit: number): Promise<unknown[]> {
    const surveys = await (await MongoHelper.getCollection('surveys'))
      .find().sort({ _id: 1 }).skip(skip).limit(limit).toArray()
    return surveys.map(MongoHelper.map)
  }

  async add(surveyData: AddSurveyModel): Promise<void> {
    const surveyCollection = await MongoHelper.getCollection('surveys')
    await surveyCollection.insertOne(surveyData)
  }
 
}