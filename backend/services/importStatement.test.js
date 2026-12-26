// Jalankan: node --test services/importStatement.test.js (memakai repository tiruan, tidak menyentuh database)
const test = require('node:test');
const assert = require('node:assert/strict');
const wallets = require('../repositories/walletRepository');
const txs = require('../repositories/cashTransactionRepository');
const cats = require('../repositories/categoryRepository');
const service = require('./walletService');

function setup() {
  const db = {
    wallets: [
      { _id: 'bank', type: 'BANK', balance: 999 },
      { _id: 'card', type: 'CREDIT_CARD', creditLimit: 1000, balance: 700 }
    ],
    txs: []
  };
  const find = (id) => db.wallets.find(w => w._id === id);
  wallets.findByUserId = async () => db.wallets.map(w => ({ ...w }));
  wallets.setBalanceSnapshot = async (id, initialBalance, balanceAsOf) => Object.assign(find(id), { initialBalance, balanceAsOf });
  wallets.updateBalanceAndLimit = async (id, balance, remainingLimit) => Object.assign(find(id), { balance, remainingLimit });
  cats.findByUserId = async () => [{ _id: 'food' }];
  txs.findByUserId = async () => db.txs;
  txs.findImportRefs = async (_, refs) => new Set(db.txs.flatMap(t => t.importRefs || []).filter(r => refs.includes(r)));
  txs.createImported = async (_, items) => { db.txs.push(...items); return items.length; };
  return { db, find };
}
const tx = (over = {}) => ({ accountId: 'bank', type: 'EXPENSE', amount: 50, date: '2026-11-10T05:00:00Z', note: 'Makan', categoryId: 'food', importRefs: ['a'], ...over });
const statement = { walletId: 'bank', closingBalance: 200, periodEnd: '2026-11-30T16:59:59Z' };

test('saldo ikut statement dan transaksi sesudahnya tetap dihitung; impor ulang dilewati', async () => {
  const { db, find } = setup();
  db.txs.push({ accountId: 'bank', type: 'EXPENSE', amount: 30, date: '2026-12-02T00:00:00Z' });
  const body = { statements: [statement], transactions: [tx(), tx({ importRefs: ['b'] })] };
  assert.deepEqual(await service.importStatement('u', body), { inserted: 2, skipped: 0 });
  assert.equal(find('bank').balance, 170);
  assert.equal(find('card').balance, 700);
  assert.deepEqual(await service.importStatement('u', body), { inserted: 0, skipped: 2 });
  assert.equal(find('bank').balance, 170);
});

test('statement lama tidak memundurkan patokan saldo', async () => {
  const { find } = setup();
  await service.importStatement('u', { statements: [statement], transactions: [] });
  await service.importStatement('u', { statements: [{ ...statement, closingBalance: 5, periodEnd: '2026-10-31T16:59:59Z' }], transactions: [] });
  assert.equal(find('bank').balance, 200);
});

test('data tidak valid ditolak sebelum ada yang tersimpan', async () => {
  const { db } = setup();
  const bad = [
    { accountId: 'orang-lain' }, { amount: -1 }, { amount: '50' }, { type: 'HAPUS' }, { categoryId: 'x' },
    { date: 'kapan' }, { importRefs: [] }, { type: 'TRANSFER' }, { type: 'TRANSFER', destinationAccountId: 'bank' }
  ];
  for (const over of bad) {
    await assert.rejects(service.importStatement('u', { statements: [statement], transactions: [tx({ importRefs: ['ok'] }), tx(over)] }), { statusCode: 400 }, JSON.stringify(over));
  }
  await assert.rejects(service.importStatement('u', { statements: [{ ...statement, walletId: 'x' }], transactions: [] }), { statusCode: 400 });
  await assert.rejects(service.importStatement('u', { statements: [{ ...statement, closingBalance: null }], transactions: [] }), { statusCode: 400 });
  assert.equal(db.txs.length, 0);
});
