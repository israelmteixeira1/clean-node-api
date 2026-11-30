import { InvalidParamError } from '../../presentation/errors'
import { Validation } from '../../presentation/protocols'

export class PasswordValidation implements Validation {
  validate(input: any): Error | undefined {
    const password = input?.password
    if (typeof password !== 'string' || Array.from(password).length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
      return new InvalidParamError('password')
    }
  }
}
