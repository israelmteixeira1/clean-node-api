import { makeSignupValidation } from './signup-validation-factory'

describe('signup password policy', () => {
  const validate = (password: string): Error | undefined => makeSignupValidation().validate({ name: 'Test', email: 'test@example.com', password, passwordConfirmation: password })

  test('requires at least eight characters', () => {
    expect(validate('1234567')).toBeTruthy()
    expect(validate('12345678')).toBeFalsy()
  })

  test('rejects passwords over 72 UTF-8 bytes', () => {
    expect(validate('é'.repeat(36))).toBeFalsy()
    expect(validate('é'.repeat(37))).toBeTruthy()
  })
})
