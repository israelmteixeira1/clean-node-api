import { SurveyRepository } from '../../../data/protocols/survey-repository'
import { SurveyMongoRepository } from '../../../infra/db/mongodb/survey/survey-mongo-repository'

export const makeSurveyRepository = (): SurveyRepository => new SurveyMongoRepository()
