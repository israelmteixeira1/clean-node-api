import { serverError } from './http-helper'
import { ValidationComposite } from '../../../validation/validators/validation-composite'
import { RequiredFieldValidation } from '../../../validation/validators/required-field-validation'

describe('nullable response regressions', () => {
  test('preserves an absent stack in a 500 response', () => {
    const error = new Error('failure')
    error.stack = undefined
    const response = serverError(error)
    expect(response.statusCode).toBe(500)
    expect(response.body.name).toBe('ServerError')
    expect(response.body.message).toBe('Internal server error.')
    expect(response.body.stack).toBeUndefined()
  })

  test('successful validation returns undefined rather than null', () => {
    expect(new ValidationComposite([new RequiredFieldValidation('name')]).validate({ name: 'Alice' })).toBeUndefined()
  })
})
