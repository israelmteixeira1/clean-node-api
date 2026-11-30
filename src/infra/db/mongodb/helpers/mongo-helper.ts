import { MongoClient, Collection } from "mongodb"

export const MongoHelper = {
  client: null as MongoClient | null,
  uri: null as string | null,

  async connect(uri: string): Promise<void> {
    this.uri = uri
    const client = await MongoClient.connect(uri)
    try {
      try {
        await client.db().collection('accounts').createIndex({ email: 1 }, { unique: true })
      } catch (error) {
        if (error?.code === 11000) {
          throw new Error('Cannot create unique accounts email index: duplicate values exist. See docs/account-email-uniqueness.md.')
        }
        throw error
      }
      await client.db().collection('surveyResponses').createIndex({ surveyId: 1, accountId: 1 }, { unique: true })
      this.client = client
    } catch (error) {
      await client.close()
      throw error
    }
  },

  async disconnect(): Promise<void> {
    if (!this.client) throw new TypeError("MongoDB client is not connected")
    await this.client.close()
    this.client = null
  },

  async getCollection(name: string): Promise<Collection> {
    if (!this.client) {
      if (!this.uri) throw new TypeError("MongoDB URI is not configured")
      await this.connect(this.uri)
    }
    if (!this.client) throw new TypeError("MongoDB client is not connected")
    return this.client.db().collection(name)
  },

  map: (collection: any): any => {
    const { _id, ...collectionWithouId } = collection
    return Object.assign({}, collectionWithouId, { id: _id })
  }
}