const { ObjectId } = require('mongodb');
const { getDb } = require('../config/db');

class CashTransactionRepository {
  get collection() {
    return getDb().collection('cash_transactions');
  }

  async findByUserId(userId, limit = 50) {
    return await this.collection
      .find({ userId: new ObjectId(userId) })
      .sort({ date: -1 })
      .limit(limit)
      .toArray();
  }

  async create(data) {
    const document = {
      userId: new ObjectId(data.userId),
      accountId: new ObjectId(data.accountId),
      destinationAccountId: data.destinationAccountId ? new ObjectId(data.destinationAccountId) : null,
      categoryId: data.categoryId ? new ObjectId(data.categoryId) : null,
      type: data.type, // 'INCOME' | 'EXPENSE' | 'TRANSFER'
      amount: data.amount,
      note: data.note || '',
      date: data.date ? new Date(data.date) : new Date(),
      createdAt: new Date()
    };
    const result = await this.collection.insertOne(document);
    return { _id: result.insertedId, ...document };
  }

  async findImportRefs(userId, refs) {
    const docs = await this.collection
      .find({ userId: new ObjectId(userId), importRefs: { $in: refs } })
      .project({ importRefs: 1 })
      .toArray();
    return new Set(docs.flatMap((d) => d.importRefs));
  }

  async createImported(userId, items) {
    if (items.length === 0) return 0;
    const createdAt = new Date();
    const result = await this.collection.insertMany(items.map((t) => ({
      userId: new ObjectId(userId),
      accountId: new ObjectId(t.accountId),
      destinationAccountId: t.destinationAccountId ? new ObjectId(t.destinationAccountId) : null,
      categoryId: t.categoryId ? new ObjectId(t.categoryId) : null,
      type: t.type,
      amount: t.amount,
      note: t.note,
      date: t.date,
      importRefs: t.importRefs,
      createdAt
    })));
    return result.insertedCount;
  }
}

module.exports = new CashTransactionRepository();
