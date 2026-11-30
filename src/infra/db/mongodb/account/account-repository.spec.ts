import { Collection } from "mongodb"
import { MongoHelper } from "../helpers/mongo-helper"
import { AccountMongoRepository } from "./account-repository"

describe('Account Mongo Repository', () => {
  let accountCollection: Collection

  beforeAll(async () => {
    await MongoHelper.connect(process.env.MONGO_URL!)
  })

  afterAll(async () => {
    await MongoHelper.disconnect()
  })

  beforeEach(async () => {
    accountCollection = await MongoHelper.getCollection('accounts')
    await accountCollection.deleteMany({})
  })

  const makeSut = (): AccountMongoRepository => {
    return new AccountMongoRepository
  }

  test('Should return an account on add success', async () => {
    const sut = makeSut()
    const account = await sut.add({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard'
    })

    expect(account).toBeTruthy()
    expect(account?.id).toBeTruthy()
    expect(account?.name).toBe('any_name')
    expect(account?.email).toBe('any_email@mail.com')
    expect(account?.password).toBe('any_passwoard')
  })

  test('throws rather than reporting a duplicate if the inserted account is not found', async () => {
    const findOne = jest.spyOn(Collection.prototype, 'findOne')
    // Jest selects MongoDB's callback overload for this spy; the repository uses the promise overload.
    ;(findOne as jest.Mock).mockResolvedValueOnce(null)
    try {
      await expect(makeSut().add({ name: 'Missing', email: 'missing@example.com', password: 'hash' })).rejects.toBeInstanceOf(TypeError)
    } finally {
      findOne.mockRestore()
    }
  })

  test('concurrent inserts of the same email create one account and return null for duplicates', async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => makeSut().add({
      name: 'Concurrent', email: 'race@example.com', password: 'hash'
    })))
    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await accountCollection.countDocuments({ email: 'race@example.com' })).toBe(1)
  })

  test('propagates duplicate key errors from other unique indexes', async () => {
    await accountCollection.createIndex({ name: 1 }, { unique: true, name: 'test_unique_name' })
    try {
      await makeSut().add({ name: 'same', email: 'first@example.com', password: 'hash' })
      await expect(makeSut().add({ name: 'same', email: 'second@example.com', password: 'hash' }))
        .rejects.toMatchObject({ code: 11000, keyPattern: { name: 1 } })
    } finally {
      await accountCollection.dropIndex('test_unique_name')
    }
  })

  test('preserves case-sensitive email lookup and uniqueness', async () => {
    await makeSut().add({ name: 'Upper', email: 'Case@example.com', password: 'hash' })
    await makeSut().add({ name: 'Lower', email: 'case@example.com', password: 'hash' })
    expect((await makeSut().loadByEmail('Case@example.com'))?.name).toBe('Upper')
    expect((await makeSut().loadByEmail('case@example.com'))?.name).toBe('Lower')
  })

  test('Should return an account on loadByEmail  success', async () => {
    const sut = makeSut()
    await accountCollection.insertOne({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard'
    })
    const account = await sut.loadByEmail('any_email@mail.com')

    expect(account).toBeTruthy()
    expect(account?.id).toBeTruthy()
    expect(account?.name).toBe('any_name')
    expect(account?.email).toBe('any_email@mail.com')
    expect(account?.password).toBe('any_passwoard')
  })

  test('Should return null if loadByEmail fails', async () => {
    const sut = makeSut()
    const account = await sut.loadByEmail('any_email@mail.com')

    expect(account).toBeFalsy()
  })

  // test('Should update the account accessToken on updateAccessToken success', async () => {
  //   const sut = makeSut()
  //   await accountCollection.insertOne({
  //     name: 'any_name',
  //     email: 'any_email@mail.com',
  //     password: 'any_passwoard'
  //   })

  //   const createdAccount = await accountCollection.findOne({email: 'any_email@mail.com'})
  //   expect(createdAccount!.accessToken).toBeFalsy()

  //   await sut.updateAccessToken(createdAccount!._id.toString(), 'any_token')
  //   const account = await accountCollection.findOne({email: 'any_email@mail.com'})
  //   expect(account).toBeTruthy()
  //   expect(account!.accessToken).toBe('any_token')
  // })

  test('Should return an account on loadByToken without role', async () => {
    const sut = makeSut()
    await accountCollection.insertOne({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard',
      accessToken: 'any_token'
    })

    const account = await sut.loadByToken('any_token')
    expect(account).toBeTruthy()
    expect(account!.id).toBeTruthy()
    expect(account!.name).toBe('any_name')
    expect(account!.email).toBe('any_email@mail.com')
    expect(account!.password).toBe('any_passwoard')
  })

  test('Should return an account on loadByToken with role', async () => {
    const sut = makeSut()
    await accountCollection.insertOne({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard',
      accessToken: 'any_token',
      role: 'admin'
    })

    const account = await sut.loadByToken('any_token', 'admin')
    expect(account).toBeTruthy()
    expect(account!.id).toBeTruthy()
    expect(account!.name).toBe('any_name')
    expect(account!.email).toBe('any_email@mail.com')
    expect(account!.password).toBe('any_passwoard')
  })

  test('Should return null on loadByToken with invalid role', async () => {
    const sut = makeSut()
    await accountCollection.insertOne({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard',
      accessToken: 'any_token'
    })

    const account = await sut.loadByToken('any_token', 'admin')
    expect(account).toBeFalsy()
  })

  test('Should return an account on loadByToken if user is admin', async () => {
    const sut = makeSut()
    await accountCollection.insertOne({
      name: 'any_name',
      email: 'any_email@mail.com',
      password: 'any_passwoard',
      accessToken: 'any_token',
      role: 'admin'
    })

    const account = await sut.loadByToken('any_token')
    expect(account).toBeTruthy()
    expect(account!.id).toBeTruthy()
    expect(account!.name).toBe('any_name')
    expect(account!.email).toBe('any_email@mail.com')
    expect(account!.password).toBe('any_passwoard')
  })

  test('Should return null if loadByToken fails', async () => {
    const sut = makeSut()
    const account = await sut.loadByToken('any_token', 'any_role')
    expect(account).toBeFalsy()
  })
})