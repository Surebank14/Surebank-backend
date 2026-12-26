const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const products = require('../src/components/Product/Service');
const accounts = require('../src/components/SBAccount/Service');
const orders = require('../src/components/EcommerceOrder/Service');
const cart = require('../src/components/Cart/Service');
const cartController = require('../src/components/Cart/Controller');
const Product = require('../src/components/Product/Model');
const SB = require('../src/components/SBAccount/Model');
const Order = require('../src/components/EcommerceOrder/Model');
const Stock = require('../src/components/ProductBranchStock/Model');
const Account = require('../src/components/Account/Model');
const Ledger = require('../src/components/AccountTransaction/Model');

// Uses an isolated, randomly named database on the local test replica set.
const port = Number(process.env.PRICE_TEST_PORT);
test('deactivation protects open orders, wallets and stock until reactivation', { skip: !port }, async t => {
  const name = 'availability_test_' + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${name}?directConnection=true`);
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  const customerId = String(new mongoose.Types.ObjectId());
  const product = await Product.create({ name: 'Fan', description: 'Test', price: 2500, categoryId: 'cat', createdBy: 'staff' });
  const productId = String(product._id);
  await Stock.create({ productId, branchId: 'branch', quantity: 9 });
  const wallet = await Account.create({ customerId, accountNumber: 'wallet', walletType: 'sb_order_wallet',
    createdBy: 'staff', availableBalance: 5000, ledgerBalance: 5000, status: 'active' });
  const item = { productId, productName: 'Fan', price: 2645, quantity: 1, subtotal: 2645 };
  const items = [item, { ...item, paidAmount: 2645 }, { ...item, fulfillmentStatus: 'delivered' }];
  const sb = await SB.create({ customerId, accountNumber: 'wallet', SBAccountNumber: 'SB1', accountMode: 'multi_item',
    productName: 'Fan', productDescription: 'Test', startDate: '2026-01-01', createdBy: 'staff',
    status: 'booked', sellingPrice: 7935, items });
  const order = await Order.create({ customerId, accountNumber: 'wallet', shippingAddress: 'Test', customerPhone: '123',
    paymentType: 'installment', totalAmount: 7935, items, orderNumber: 'O1', SBAccountNumber: 'SB1' });
  const staff = { role: 'Admin', staffId: 'staff' };
  const args = { SBAccountNumber: 'SB1', itemId: '0', createdBy: 'staff', requesterRole: 'Admin' };
  assert.deepEqual(await products.getDeactivationImpact(productId), {
    customers: 1, paidCustomers: 1, requests: 1, paidAmount: 2645
  });
  await cart.addToCart({ customerId }, productId, 1);
  await products.deleteProduct(productId);
  let cartView;
  await cartController.getCart({ customer: { customerId } }, {
    status(code) { assert.equal(code, 200); return this; },
    json(body) { cartView = body; }
  });
  assert.equal(cartView.items[0].isOutOfMarket, true);
  assert.equal((await products.getAllProducts()).length, 0);
  assert.equal((await products.getAllProductsAdmin())[0].isActive, false);
  const [view] = await accounts.getCustomerSBAccountById(customerId);
  assert.deepEqual(view.items.map(i => i.requiresReplacement), [true, true, false]);
  await assert.rejects(accounts.createSBAccount({ accountNumber: 'wallet', items: [item] }), /out of market/);
  await assert.rejects(accounts.requestSBAccountItemFromWallet(args), /out of market/);
  await assert.rejects(accounts.markSBAccountItemDelivered({ ...args, itemId: '1' }), /out of market/);
  await assert.rejects(cart.priceCartItemsForPaymentType([item]), /no longer available/);
  await assert.rejects(orders.payOrderItemFromWallet({ customerId, orderNumber: 'O1', itemId: order.items[0]._id }), /out of market/);
  await assert.rejects(orders.payoffRemainingBalanceFromWallet('O1', customerId), /out of market/);
  await assert.rejects(orders.updateOrderItemFulfillment(order._id, order.items[1]._id, 'delivered', staff), /out of market/);
  for (const status of ['shipped', 'delivered']) {
    await assert.rejects(orders.updateOrderStatus(order._id, status, staff), /out of market/);
  }
  assert.equal((await Account.findById(wallet._id)).availableBalance, 5000);
  assert.equal(await Ledger.countDocuments(), 0);
  assert.equal((await SB.findById(sb._id)).items[1].paidAmount, 2645);
  assert.equal((await Order.findById(order._id)).items[1].paidAmount, 2645);
  await products.updateProduct(productId, { isActive: 'true' });
  assert.equal((await products.getAllProducts()).length, 1);
  assert.equal((await Stock.findOne({ productId })).quantity, 9);
  const legacy = await Product.create({ name: 'Light', description: 'Test', price: 2500, categoryId: 'cat', createdBy: 'staff', stock: 7 });
  await products.deleteProduct(legacy._id);
  assert.equal((await products.updateProduct(legacy._id, { isActive: 'true' })).stock, 7);
  assert.equal((await accounts.getCustomerSBAccountById(customerId))[0].items[0].requiresReplacement, false);
});
