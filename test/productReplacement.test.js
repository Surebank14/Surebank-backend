const { test } = require('node:test');
const assert = require('node:assert/strict');
const service = require('../src/components/EcommerceOrder/Service');
const Order = require('../src/components/EcommerceOrder/Model');
const SB = require('../src/components/SBAccount/Model');
const Account = require('../src/components/Account/Model');
const Customer = require('../src/components/Customer/Model');
const Product = require('../src/components/Product/Model');
const Cart = require('../src/components/Cart/Service');
const Transactions = require('../src/components/AccountTransaction/Service');
const Ledger = require('../src/components/AccountTransaction/Model');
const Referral = require('../src/components/Referral/Service');

for (const linked of [false, true]) {
  for (const staff of [false, true]) {
    for (const [paidAmount, otherPaid] of [[0, 0], [40000, 0], [80000, 0], [80000, 10000]]) {
      test(`${linked ? 'linked' : 'standalone'} ${staff ? 'staff' : 'customer'} reverses ${paidAmount} and retains ${otherPaid}`, async (t) => {
        const wallet = { _id: 'wallet', availableBalance: 100000, ledgerBalance: 100000 };
        const entries = [];
        const items = [{ _id: 'old', productId: 'old', quantity: 2, subtotal: 80000, paidAmount }];
        const history = [];
        if (otherPaid) {
          items.push({ _id: 'other', productId: 'other', subtotal: otherPaid, paidAmount: otherPaid });
          history.push({ direction: 'Debit', amount: otherPaid, transactionRef: 'ITEM_PAYMENT_O1_other_123' });
        }
        items.set = function (i, value) { this[i] = { ...value, _id: 'new' }; };
        const sb = {
          _id: 'sb', accountMode: 'multi_item', SBAccountNumber: 'SB1', customerId: 'customer',
          items, status: 'booked', save() { return this; }
        };
        const order = { ...sb, orderNumber: 'O1', status: 'paid', paymentType: 'installment' };
        const mock = t.mock.method.bind(t.mock);
        mock(Order, 'findOne', () => linked ? order : null);
        mock(SB, 'findOne', () => ({ ...sb, lean: () => sb }));
        mock(SB, 'findByIdAndUpdate', () => sb);
        mock(SB, 'findOneAndUpdate', (_, update) => Object.assign(sb, update.$set));
        mock(Product, 'findById', id => ({ _id: id, name: 'New', price: 15000 }));
        mock(Product, 'find', () => ({ select: () => ({ lean: () => [{ _id: 'new' }] }) }));
        mock(Cart, 'calculateCustomerSellingPrice', price => price);
        mock(Customer, 'findById', () => ({ _id: 'customer' }));
        mock(Account, 'findOne', () => wallet);
        mock(Account, 'findByIdAndUpdate', (_, update) => Object.assign(wallet, update.$set));
        mock(Transactions, 'DepositTransactionAccount', entry => entries.push(entry));
        mock(Ledger, 'find', () => ({ sort: () => ({ lean: () => history.concat(entries) }) }));
        mock(Ledger, 'findOne', () => ({ lean: () => null }));
        mock(Referral, 'creditReferralIncentivesForOrder', () => null);

        const args = { itemId: '0', productId: 'new' };
        const result = staff
          ? await service.replaceInstallmentOrderItemBySBAccount({ ...args, SBAccountNumber: 'SB1', actorId: 'staff' })
          : await service.replaceInstallmentOrderItem({ ...args, orderNumber: linked ? 'O1' : 'SB1', customerId: 'customer' });
        assert.deepEqual(result.productChangePayment, { reversedAmount: paidAmount, paidAmount: 0, paymentStatus: 'unpaid' });
        assert.equal(wallet.availableBalance, 100000 + paidAmount);
        assert.equal(wallet.ledgerBalance, wallet.availableBalance);
        assert.deepEqual(entries.map(e => [e.package, e.direction, e.amount]), paidAmount
          ? [['Wallet', 'Credit', paidAmount], ['SB', 'Debit', paidAmount]] : []);
        const refreshed = await service.getOrderByNumber(linked ? 'O1' : 'SB1');
        for (const view of [result, refreshed]) {
          assert.equal(view.items[0].paidAmount, 0);
          assert.equal(view.items[0].paymentStatus, 'unpaid');
          assert.equal(view.items[0].fulfillmentStatus, 'pending');
          assert.equal(view.paymentStatus, otherPaid ? 'partial' : 'unpaid');
          assert.equal(view.installmentPlan.totalPaid, otherPaid);
          if (otherPaid) assert.equal(view.items[1].paidAmount, otherPaid);
          assert.equal(view.installmentPlan.remainingBalance, 30000);
        }
      });
    }
  }
}
