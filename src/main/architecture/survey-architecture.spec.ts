import { readFileSync } from 'fs'
import { join } from 'path'

test('survey routes depend on a contract rather than MongoDB or its repository', () => {
  const routes = readFileSync(join(__dirname, '../routes/survey-routes.ts'), 'utf8')
  expect(routes).not.toMatch(/from ['"]mongodb['"]|MongoHelper|SurveyMongoRepository/)
})
