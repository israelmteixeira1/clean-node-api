export interface SurveyRepository {
  isValidId(id: string): boolean
  loadPage(skip: number, limit: number): Promise<unknown[]>
  loadById(id: string): Promise<{ id: string, answers: Array<{ answer: string }> } | null>
  saveResponse(surveyId: string, accountId: string, answer: string): Promise<void>
  countResponses(surveyId: string): Promise<Array<{ answer: string, count: number }>>
}
