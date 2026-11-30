import { Router } from 'express'
import { makeSurveyRepository } from '../factories/survey/survey-repository-factory'
import { adaptMiddleware } from '../adapters/express/express-middleware-adapter'
import { adaptRoute } from '../adapters/express/express-route-adapter'
import { makeAddSurveyController } from '../factories/controllers/add-survey/add-survey-controller-factory'
import { makeAuthMiddleware } from '../factories/middlewares/auth-middleware-factory'

export default (router: Router): void => {
  const adminAuth = adaptMiddleware(makeAuthMiddleware('admin'))
  const auth = adaptMiddleware(makeAuthMiddleware())
  const surveyRepository = makeSurveyRepository()
  router.post('/surveys', adminAuth, (req, res, next) => {
    const { question, answers } = req.body || {}
    if (typeof question !== 'string' || !question.trim() || !Array.isArray(answers) || answers.length < 2 ||
        answers.some(item => !item || typeof item.answer !== 'string' || !item.answer.trim() || (item.image !== undefined && typeof item.image !== 'string')) ||
        new Set(answers.map(item => item.answer)).size !== answers.length) {
      res.status(400).json({ error: 'Invalid survey' }); return
    }
    next()
  }, adaptRoute(makeAddSurveyController()))
  router.get('/surveys', auth, async (req, res, next) => {
    try {
      const pageText = req.query.page ?? '1'
      const limitText = req.query.limit ?? '20'
      if (typeof pageText !== 'string' || typeof limitText !== 'string' || !/^[1-9]\d*$/.test(pageText) || !/^[1-9]\d*$/.test(limitText)) {
        res.status(400).json({ error: 'Invalid pagination' }); return
      }
      const page = Number(pageText)
      const limit = Number(limitText)
      const skip = (page - 1) * limit
      if (!Number.isSafeInteger(skip) || limit > 100) { res.status(400).json({ error: 'Invalid pagination' }); return }
      const surveys = await surveyRepository.loadPage(skip, limit)
      res.json(surveys)
    } catch (error) { next(error) }
  })
  const result = async (req, res, next): Promise<void> => {
    try {
      if (!surveyRepository.isValidId(req.params.id)) { res.status(400).json({ error: 'Invalid survey id' }); return }
      const survey = await surveyRepository.loadById(req.params.id)
      if (!survey) { res.status(404).json({ error: 'Survey not found' }); return }
      if (new Set(survey.answers.map(item => item.answer)).size !== survey.answers.length) {
        res.status(409).json({ error: 'Survey has duplicate answers' }); return
      }
      if (req.method === 'PUT') {
        if (typeof req.body?.answer !== 'string' || !survey.answers.some(item => item.answer === req.body.answer)) {
          res.status(400).json({ error: 'Invalid answer' }); return
        }
        await surveyRepository.saveResponse(survey.id, String(req.accountId), req.body.answer)
      }
      const counts = await surveyRepository.countResponses(survey.id)
      const byAnswer = new Map(counts.map(item => [item.answer, item.count]))
      res.json({ surveyId: survey.id, total: counts.reduce((total, item) => total + item.count, 0),
        answers: survey.answers.map(item => ({ answer: item.answer, count: byAnswer.get(item.answer) || 0 })) })
    } catch (error) { next(error) }
  }
  router.put('/surveys/:id/result', auth, result)
  router.get('/surveys/:id/result', auth, result)
}
