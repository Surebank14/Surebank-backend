const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Account = require('../src/components/Account/Model');
const Customer = require('../src/components/Customer/Model');
const Branch = require('../src/components/Branch/Model');
const { getAllAvailableBalance, getSBWalletBalance } = require('../src/components/Dashboard/AdminDashboard/Service');
const router = require('../src/components/Dashboard/AdminDashboard/Routes');
const { staffAuth, adminOnly } = require('../src/components/Middleware');

test('SB wallet customer report requires an authenticated admin', () => {
  const route = router.stack.find(layer => layer.route?.path === '/sbwalletbalance').route;
  assert.deepEqual(route.stack.slice(0, 2).map(layer => layer.handle), [staffAuth, adminOnly]);
});

const port = Number(process.env.PRICE_TEST_PORT);
test('admin wallet cards reconcile across legacy wallets, filters and pages', { skip: !port }, async t => {
  const name = 'wallet_test_' + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${name}?directConnection=true`);
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  const customer = await Customer.collection.insertOne({ firstName: 'Ada', lastName: 'Test' });
  const branch = await Branch.collection.insertOne({ name: 'Test branch' });
  const branchId = String(branch.insertedId);
  const base = { branchId, customerId: String(customer.insertedId), ledgerBalance: 999999,
    createdAt: new Date('2025-03-03T10:00:00Z') };
  const sb = { ...base, walletType: 'sb_order_wallet' };
  await Account.collection.insertMany([
    { ...base, accountNumber: 'legacy', availableBalance: 20000 },
    { ...base, accountNumber: 'free', walletType: 'free_to_withdraw', availableBalance: 55000 },
    { ...sb, accountNumber: 'sb1', availableBalance: 300000 },
    { ...sb, accountNumber: 'sb2', availableBalance: 200000, branchId: 'other', createdAt: new Date('2025-01-02T10:00:00Z') },
    ...Array.from({ length: 24 }, (_, i) => ({ ...sb, accountNumber: 'empty' + i, availableBalance: 0 }))
  ]);
  const free = await getAllAvailableBalance();
  const summary = await getSBWalletBalance();
  assert.equal(free, 75000);
  assert.deepEqual(summary, { total: 500000, count: 26 });
  assert.equal(free + summary.total, 575000);
  const first = await getSBWalletBalance(null, null, 1);
  const second = await getSBWalletBalance(null, null, 2);
  assert.equal(first.wallets.length, 25);
  assert.equal(second.wallets.length, 1);
  assert.equal(first.total, summary.total);
  assert.equal(first.wallets[0].customerName, 'Ada Test');
  assert.equal(first.wallets[0].branchName, 'Test branch');
  assert.equal(first.wallets[0].accountNumber, 'sb1');
  const rows = first.wallets.concat(second.wallets);
  assert.equal(new Set(rows.map(w => w.accountNumber)).size, 26);
  assert.equal(rows.reduce((sum, w) => sum + w.availableBalance, 0), summary.total);
  const date = { startDate: '2025-03-03', endDate: '2025-03-03' };
  assert.equal((await getSBWalletBalance(date)).total, 300000);
  assert.equal((await getSBWalletBalance(null, 'other')).total, 200000);
  assert.equal((await getSBWalletBalance(date, branchId, 1)).total, 300000);
  assert.deepEqual((await getSBWalletBalance(date, 'other', 1)).wallets, []);
  assert.equal(await getAllAvailableBalance(date, 'other'), 0);
  assert.equal(await getAllAvailableBalance(date, branchId), 75000);
});
