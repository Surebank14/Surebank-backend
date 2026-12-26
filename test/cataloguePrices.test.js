const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { updateProduct } = require('../src/components/Product/Service');
const Product = require('../src/components/Product/Model');
const SB = require('../src/components/SBAccount/Model');
const Order = require('../src/components/EcommerceOrder/Model');
const Cart = require('../src/components/Cart/Model');

// Set PRICE_TEST_PORT to a local MongoDB replica set port. Each run uses a new database.
const port = Number(process.env.PRICE_TEST_PORT);
test('catalogue edits synchronize customer prices atomically', { skip: !port }, async t => {
  const name = 'price_test_' + new mongoose.Types.ObjectId();
  await mongoose.connect(`mongodb://127.0.0.1:${port}/${name}?directConnection=true`);
  t.after(async () => {
    try { await mongoose.connection.dropDatabase(); } finally { await mongoose.disconnect(); }
  });
  const base = { name: 'Fan', description: 'Test', price: 2500, categoryId: 'cat', createdBy: 'staff' };
  const product = await Product.create(base);
  const item = { productId: String(product._id), productName: 'Fan', price: 2645, quantity: 1,
    subtotal: 2645, costSubtotal: 1000, profitAmount: 1645 };
  const customer = { customerId: 'customer', accountNumber: 'a' };
  const account = { ...customer, accountMode: 'multi_item', productName: 'Fan', productDescription: 'Test',
    startDate: '2026-01-01', createdBy: 'staff', status: 'booked', sellingPrice: 2645 };
  const order = { ...customer, shippingAddress: 'Test', customerPhone: '123', paymentType: 'installment',
    totalAmount: 2645, items: [item] };
  const items = [item, { ...item, paidAmount: 2645 }, { ...item, paidAmount: 100 },
    { ...item, fulfillmentStatus: 'delivered' }, { ...item, fulfillmentStatus: 'completed' }];
  const linked = await SB.create({ ...account, SBAccountNumber: 'linked', items, sellingPrice: 13225 });
  const standalone = await SB.create({ ...account, SBAccountNumber: 'solo', sellingPrice: 5290,
    items: [{ ...item, quantity: 2, subtotal: 5290, costSubtotal: 2000 }] });
  const linkedOrder = await Order.create({ ...order, orderNumber: 'one', SBAccountNumber: 'linked',
    items, totalAmount: 13225, paymentStatus: 'partial', installmentPlan: { totalPaid: 2745 } });
  const cancelled = await Order.create({ ...order, orderNumber: 'cancelled', status: 'cancelled' });
  const paid = await Order.create({ ...order, orderNumber: 'paid', paymentStatus: 'paid' });
  const appended = await SB.create({ ...account, SBAccountNumber: 'appended', sellingPrice: 5290,
    items: [{ ...item, paidAmount: 2645 }, item] });
  await Order.create({ ...order, orderNumber: 'previous', SBAccountNumber: 'appended',
    paymentStatus: 'paid', items: [{ ...item, paidAmount: 2645 }] });
  const cart = await Cart.create({ items: [item], totalAmount: 2645 });

  await updateProduct(product._id, { price: 5000 });
  assert.deepEqual((await SB.findById(appended._id)).items.map(i => i.price), [2645, 5290]);
  const fresh = await SB.findById(standalone._id);
  assert.equal(fresh.sellingPrice, 10580);
  assert.equal(fresh.profit, 8580);
  assert.equal(fresh.items[0].costSubtotal, 2000);
  assert.equal(fresh.items[0].quantity, 2);
  assert.equal((await Cart.findById(cart._id)).totalAmount, 5290);
  const updated = await Order.findById(linkedOrder._id);
  const updatedSB = await SB.findById(linked._id);
  for (const doc of [updated, updatedSB]) {
    assert.deepEqual(doc.items.map(i => i.price), [5290, 2645, 2645, 2645, 2645]);
    assert.deepEqual(doc.items.map(i => i.paidAmount), [0, 2645, 100, 0, 0]);
  }
  assert.equal(updatedSB.sellingPrice, 15870);
  assert.equal(updated.totalAmount, updatedSB.sellingPrice);
  assert.equal(updated.installmentPlan.remainingBalance, 13125);
  assert.equal(updated.installmentPlan.totalPaid, 2745);
  for (const doc of [cancelled, paid]) assert.equal((await Order.findById(doc._id)).totalAmount, 2645);

  await updateProduct(product._id, { price: 2000 });
  assert.equal((await SB.findById(standalone._id)).sellingPrice, 4290);
  const failure = t.mock.method(Cart.prototype, 'save', async () => { throw Error('cart failed'); });
  await assert.rejects(updateProduct(product._id, { price: 3000 }), /cart failed/);
  failure.mock.restore();
  assert.equal((await Product.findById(product._id)).price, 2000);
  assert.equal((await SB.findById(standalone._id)).sellingPrice, 4290);
  assert.equal((await Order.findById(linkedOrder._id)).items[0].price, 2145);

  const options = [{ name: 'Size', values: ['S', 'L'] }];
  const variant = await Product.create({ ...base, hasVariations: true, variationOptions: options,
    variations: ['S', 'L'].map(size => ({ name: size, price: 2500, optionValues: { Size: size } })) });
  const variants = variant.variations.map(v => v.toObject({ flattenMaps: true }));
  const varied = await SB.create({ ...account, SBAccountNumber: 'varied',
    items: variants.map(v => ({ ...item, productId: String(variant._id), variationId: String(v._id) })) });
  variants[0].price = 5000;
  await updateProduct(variant._id, { hasVariations: true, variationOptions: options, variations: variants });
  assert.deepEqual((await SB.findById(varied._id)).items.map(i => i.price), [5290, 2645]);
});
