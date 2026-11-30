import { AddAccountRepository } from "../../../../data/protocols/db/account/add-account-repository";
import { LoadAccountByEmailRepository } from "../../../../data/protocols/db/account/load-account-by-email-repository";
import { LoadAccountByTokenRepository } from "../../../../data/protocols/db/account/load-account-by-token-repository";
import { UpdateAccessTokenRepository } from "../../../../data/protocols/db/account/update-access-token-repository";
import { AccountModel } from "../../../../domain/models/account";
import { AddAccountModel } from "../../../../domain/usecases/add-account";
import { MongoHelper } from "../helpers/mongo-helper";

export class AccountMongoRepository implements AddAccountRepository, LoadAccountByEmailRepository, UpdateAccessTokenRepository, LoadAccountByTokenRepository {
  async add(account: AddAccountModel): Promise<AccountModel | null> {
    const accountCollection = await MongoHelper.getCollection('accounts')
    try {
      await accountCollection.insertOne(account)
    } catch (error) {
      if (error?.code === 11000 && error?.keyPattern?.email === 1 && Object.keys(error.keyPattern).length === 1) {
        return null
      }
      throw error
    }
    const accountCreated = await accountCollection.findOne({ email: account.email })

    if (!accountCreated) {
      throw new TypeError("Cannot destructure missing account after insert")
    }

    const { _id, ...accountWithoutId } = accountCreated

    const accountCreatedBody = {
      _id: _id,
      email: accountWithoutId.email,
      name: accountWithoutId.name,
      password: accountWithoutId.password
    }
    return MongoHelper.map(accountCreatedBody)
  }

  async loadByEmail(email: string): Promise<AccountModel | null> {
    const accountCollection = await MongoHelper.getCollection('accounts')
    const account = await accountCollection.findOne({ email })

    if(!account) {
      return null
    }

    const { _id, ...accountWithoutId } = account

    const accountLoadBody = {
      _id: _id,
      email: accountWithoutId.email,
      name: accountWithoutId.name,
      password: accountWithoutId.password
    }

    return MongoHelper.map(accountLoadBody)
  }

  async updateAccessToken(id: string, accessToken: string): Promise<void> {
    const accountCollection = await MongoHelper.getCollection('accounts')
    await accountCollection.updateOne({
      _id: id
    }, {
      $set: {
        accessToken
      }
    })
  }

  async loadByToken (token: string, role?: string): Promise<AccountModel| null> {
    const accountCollection = await MongoHelper.getCollection('accounts')
    const account = await accountCollection.findOne({
      accessToken: token,
      $or: [{
        role
      }, {
        role: 'admin'
      }]
    })
    return account && MongoHelper.map(account)
  }
}