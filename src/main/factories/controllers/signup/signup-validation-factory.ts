import { CompareFieldsValidation, EmailValidation, RequiredFieldValidation, ValidationComposite } from "../../../../validation/validators";
import { Validation } from "../../../../presentation/protocols/validation";
import { EmailValidatorAdapter } from "../../../adapters/validators/email-validator-adapter";
import { PasswordValidation } from '../../../../validation/validators/password-validation'

export const makeSignupValidation = (): ValidationComposite => {
  const validations: Validation[] = []
  for (const field of ['name', 'email', 'password', 'passwordConfirmation']) {
    validations.push(new RequiredFieldValidation(field))
  }
  validations.push(new CompareFieldsValidation('password', 'passwordConfirmation'))
  validations.push(new EmailValidation('email', new EmailValidatorAdapter()))
  validations.push(new PasswordValidation())
  return new ValidationComposite(validations)
}