const Account = require('../../../Account/Model/index');
const AccountTransaction = require('../../../AccountTransaction/Model/index');
const DSAccount = require('../../../DSAccount/Model');
const SBAccount = require('../../../SBAccount/Model');
const SureBankAccount = require('../../../SureBankAccount/Model');
const Expenditure = require('../../../Expenditure/Model');
const FDAccount = require('../../../FDAccount/Model');
const Order = require('../../../SBAccount/Model/order');
const EcommerceOrder = require('../../../EcommerceOrder/Model');
const Product = require('../../../Product/Model');
const Branch = require('../../../Branch/Model');
const Customer = require('../../../Customer/Model');
const Staff = require('../../../Staff/Model');
const BonusLedger = require('../../../Referral/Model/BonusLedger');
const ReferralLedger = require('../../../Referral/Model/ReferralLedger');
const ReferralSetting = require('../../../Referral/Model/ReferralSetting');
const ReferralService = require('../../../Referral/Service');
const {
  getSBPackageItemSummary,
  getSBPackageCountValue,
} = require('../../utils/sbPackageItemCount');
const {
  getDSNonPayingCustomers,
  getSBNonPayingCustomers,
} = require('../../utils/nonPayingCustomers');

const normalizeDateInput = (dateInput) => {
  if (dateInput && typeof dateInput === 'object' && !Array.isArray(dateInput)) {
    return {
      date: dateInput.date || '',
      startDate: dateInput.startDate || '',
      endDate: dateInput.endDate || '',
    };
  }

  return { date: dateInput || '', startDate: '', endDate: '' };
};

const hasDateFilter = (dateInput) => {
  const { date, startDate, endDate } = normalizeDateInput(dateInput);
  return Boolean(date || startDate || endDate);
};

const getStartOfDay = (value) => {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
};

const getEndOfDay = (value) => {
  const date = new Date(value);
  date.setHours(23, 59, 59, 999);
  return date;
};

const buildCumulativeCreatedAtQuery = (dateInput) => {
  const { date, startDate, endDate } = normalizeDateInput(dateInput);

  if (startDate || endDate) {
    const createdAt = {};
    if (startDate) {
      createdAt.$gte = getStartOfDay(startDate);
    }
    createdAt.$lte = endDate ? getEndOfDay(endDate) : getEndOfDay(new Date());
    return createdAt;
  }

  return { $lte: date ? getEndOfDay(date) : getEndOfDay(new Date()) };
};

const buildDailyCreatedAtQuery = (dateInput) => {
  const { date, startDate, endDate } = normalizeDateInput(dateInput);

  if (startDate || endDate) {
    const createdAt = {};
    if (startDate) {
      createdAt.$gte = getStartOfDay(startDate);
    }
    createdAt.$lte = endDate ? getEndOfDay(endDate) : getEndOfDay(new Date());
    return createdAt;
  }

  const effectiveDate = date || new Date();
  return {
    $gte: getStartOfDay(effectiveDate),
    $lte: getEndOfDay(effectiveDate),
  };
};
const mongoose = require('mongoose');

const ECOMMERCE_DEPOSIT_NARRATION_PATTERN = /^(Wallet Funding|SB Order Wallet Funding|Order Payment to Wallet)/i;
const ECOMMERCE_DS_DEPOSIT_NARRATION_PATTERN = /^DS Deposit via Ecommerce/i;
const STAFF_SB_ORDER_WALLET_DEPOSIT_NARRATION_PATTERN = /^(Deposited by .* for Order|SB Order Wallet Deposit)/i;
const STAFF_STATS_QUERY_FILTER = { $ne: true };
const STAFF_TRANSACTION_EXCLUDED_NARRATION_QUERY = {
  $not: /^(Wallet Transfer to SB Account|To (SB|DS) account .* from wallet)/i
};

const buildStaffSBContributionQuery = (filters = {}) => ({
  ...filters,
  direction: 'Credit',
  excludeFromStaffStats: STAFF_STATS_QUERY_FILTER,
  $or: [
    {
      package: 'SB',
      narration: STAFF_TRANSACTION_EXCLUDED_NARRATION_QUERY
    },
    {
      package: 'Wallet',
      narration: { $regex: STAFF_SB_ORDER_WALLET_DEPOSIT_NARRATION_PATTERN }
    }
  ]
});

const buildStaffTransactionHistoryQuery = (createdBy) => ({
  createdBy,
  excludeFromStaffStats: STAFF_STATS_QUERY_FILTER,
  $or: [
    {
      package: { $in: ['SB', 'DS', 'FD'] },
      direction: { $in: ['Debit', 'Credit'] },
      narration: STAFF_TRANSACTION_EXCLUDED_NARRATION_QUERY
    },
    {
      package: 'Wallet',
      direction: 'Credit',
      narration: { $regex: STAFF_SB_ORDER_WALLET_DEPOSIT_NARRATION_PATTERN }
    }
  ]
});

const safelyCreditPendingTransactionBonuses = async () => {
  try {
    return await ReferralService.creditPendingTransactionBonuses();
  } catch (error) {
    console.error('Failed to credit pending transaction bonuses:', error);
    return { checked: 0, credited: 0, error: error.message };
  }
};

const safelyCreditPendingSBReferralIncentives = async () => {
  try {
    return await ReferralService.creditPendingSBReferralIncentives();
  } catch (error) {
    console.error('Failed to credit pending SB referral incentives:', error);
    return { checked: 0, credited: 0, error: error.message };
  }
};

const buildEcommerceDepositTransactionQuery = ({ date = null, branchId = null, createdBy = null } = {}) => {
  const query = {
    package: 'Wallet',
    direction: 'Credit',
    narration: { $regex: ECOMMERCE_DEPOSIT_NARRATION_PATTERN }
  };

  const endDate = date ? new Date(date) : new Date();
  endDate.setHours(23, 59, 59, 999);
  query.createdAt = buildCumulativeCreatedAtQuery(date);

  if (branchId) {
    query.branchId = branchId;
  }

  if (createdBy) {
    query.createdBy = createdBy;
  }

  return query;
};

const buildEcommerceDSDepositTransactionQuery = ({ date = null, branchId = null, createdBy = null } = {}) => {
  const query = {
    package: 'DS',
    direction: 'Credit',
    narration: { $regex: ECOMMERCE_DS_DEPOSIT_NARRATION_PATTERN },
    createdAt: buildCumulativeCreatedAtQuery(date),
  };

  if (branchId) {
    query.branchId = branchId;
  }

  if (createdBy) {
    query.createdBy = createdBy;
  }

  return query;
};

const formatStaffName = (staff) => {
  if (!staff) return 'Ecommerce';
  return `${staff.firstName || ''} ${staff.lastName || ''}`.trim() || 'Ecommerce';
};

const formatCustomerName = (customer) => {
  if (!customer) return 'N/A';
  return `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || customer.phone || 'N/A';
};

const isValidObjectId = (value) => {
  if (!value || typeof value !== 'string') return false;
  return mongoose.Types.ObjectId.isValid(value);
};


// Date filters select wallets by creation date. Balances are current, not historical.
const walletFilter = (walletType, date, branchId) => ({
  walletType,
  createdAt: buildCumulativeCreatedAtQuery(date),
  ...(branchId ? { branchId } : {})
});

const balanceGroup = {
  $group: { _id: null, total: { $sum: '$availableBalance' }, count: { $sum: 1 } }
};

async function getAllAvailableBalance(date = null, branchId = null) {
  // Older customer accounts have no walletType. MongoDB null also matches missing fields.
  const filter = walletFilter({ $in: ['free_to_withdraw', null] }, date, branchId);
  const [summary] = await Account.aggregate([{ $match: filter }, balanceGroup]);
  return summary?.total ?? 0;
}

async function getSBWalletBalance(date = null, branchId = null, page = null) {
  const match = { $match: walletFilter('sb_order_wallet', date, branchId) };
  if (page === null) {
    const [summary] = await Account.aggregate([match, balanceGroup]);
    return { total: summary?.total ?? 0, count: summary?.count ?? 0 };
  }

  const pageSize = 25;
  const [{ summary, wallets }] = await Account.aggregate([
    match,
    { $facet: {
      summary: [balanceGroup],
      wallets: [
        { $sort: { availableBalance: -1, _id: 1 } },
        { $skip: (page - 1) * pageSize },
        { $limit: pageSize },
        { $project: { customerId: 1, accountNumber: 1, availableBalance: 1, branchId: 1 } }
      ]
    } }
  ]);
  const ids = field => [...new Set(wallets.map(wallet => wallet[field]).filter(isValidObjectId))];
  const [customers, branches] = await Promise.all([
    Customer.find({ _id: { $in: ids('customerId') } }).select('firstName lastName').lean(),
    Branch.find({ _id: { $in: ids('branchId') } }).select('name').lean()
  ]);
  const names = new Map(customers.map(c => [String(c._id), formatCustomerName(c)]));
  const locations = new Map(branches.map(b => [String(b._id), b.name]));
  return {
    total: summary[0]?.total ?? 0,
    count: summary[0]?.count ?? 0,
    page,
    pageSize,
    wallets: wallets.map(wallet => ({
      _id: wallet._id,
      customerName: names.get(wallet.customerId) || 'N/A',
      branchName: locations.get(wallet.branchId) || 'N/A',
      accountNumber: wallet.accountNumber,
      availableBalance: wallet.availableBalance
    }))
  };
}
async function getAllDSAccount(date = null, branchId = null) {
  try {
    let query = {}; // base query for DSAccount

    // Filter by date if provided or default to today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // Filter by branchId if provided
    if (branchId) {
      query.branchId = branchId;
    }

    // Aggregate total contribution
    const result = await DSAccount.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          totalContribution: { $sum: "$totalContribution" }
        }
      }
    ]);

    return result[0]?.totalContribution || 0;
  } catch (error) {
    console.error("Error calculating total DSAccount contribution:", error);
    throw new Error("Failed to calculate total DSAccount contribution");
  }
}
async function getAllDSAccountWithdrawal(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Debit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };

     // Filter by date if provided or default to today
     const endDate = date ? new Date(date) : new Date();
     endDate.setHours(23, 59, 59, 999);
     query.createdAt = buildCumulativeCreatedAtQuery(date);

    if (branchId) {
        query.branchId = branchId;
    }


    const transactions = await AccountTransaction.find(query);
    // return transactions

    // Sum up all withdrawal amounts directly
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;

     

    return totalBalance;
}

async function getDSAccountWithdrawalReport(date = null, branchId = null) {
  const query = {
    package: 'DS',
    direction: 'Debit',
    narration: 'Withdrawal',
    excludeFromStaffStats: STAFF_STATS_QUERY_FILTER,
    createdAt: buildDailyCreatedAtQuery(date)
  };

  if (branchId) {
    query.branchId = branchId;
  }

  const transactions = await AccountTransaction.find(query)
    .sort({ createdAt: -1 })
    .lean();

  const customerIds = [...new Set(
    transactions
      .map((transaction) => transaction.customerId?.toString())
      .filter(isValidObjectId)
  )];
  const branchIds = [...new Set(
    transactions
      .map((transaction) => transaction.branchId?.toString())
      .filter(isValidObjectId)
  )];
  const staffIds = [...new Set(
    transactions
      .map((transaction) => transaction.createdBy?.toString())
      .filter(isValidObjectId)
  )];
  const accountTypeIds = [...new Set(
    transactions
      .map((transaction) => transaction.accountTypeId?.toString())
      .filter(isValidObjectId)
  )];

  const [customers, branches, staffList, dsAccounts] = await Promise.all([
    Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone').lean(),
    Branch.find({ _id: { $in: branchIds } }).select('_id name').lean(),
    Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean(),
    DSAccount.find({ _id: { $in: accountTypeIds } }).select('_id DSAccountNumber accountNumber accountType amountPerDay totalContribution').lean(),
  ]);

  const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
  const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
  const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));
  const dsAccountMap = new Map(dsAccounts.map((account) => [account._id.toString(), account]));

  return transactions.map((transaction) => {
    const dsAccount = dsAccountMap.get(transaction.accountTypeId?.toString()) || null;

    return {
      _id: transaction._id,
      customerName: formatCustomerName(customerMap.get(transaction.customerId?.toString()) || null),
      narration: transaction.narration,
      amount: Number(transaction.amount || 0),
      balance: Number(transaction.balance || 0),
      date: transaction.createdAt,
      branchName: branchMap.get(transaction.branchId?.toString())?.name || 'N/A',
      staffName: formatStaffName(staffMap.get(transaction.createdBy?.toString()) || null),
      packageName: 'DS',
      dsAccountNumber: dsAccount?.DSAccountNumber || 'N/A',
      accountNumber: transaction.accountNumber || dsAccount?.accountNumber || 'N/A',
      accountType: dsAccount?.accountType || 'N/A',
      amountPerDay: Number(dsAccount?.amountPerDay || 0),
    };
  });
}

async function getAllFreeToWithdrawWithdrawal(date = null, branchId = null) {
    const query = {
      package: 'Account',
      direction: 'Debit',
      narration: 'Withdrawal',
      excludeFromStaffStats: STAFF_STATS_QUERY_FILTER,
      createdAt: buildDailyCreatedAtQuery(date)
    };

    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await AccountTransaction.find(query);
    return transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
}

async function getFreeToWithdrawWithdrawalReport(date = null, branchId = null) {
  const query = {
    package: 'Account',
    direction: 'Debit',
    narration: 'Withdrawal',
    excludeFromStaffStats: STAFF_STATS_QUERY_FILTER,
    createdAt: buildDailyCreatedAtQuery(date)
  };

  if (branchId) {
    query.branchId = branchId;
  }

  const transactions = await AccountTransaction.find(query)
    .sort({ createdAt: -1 })
    .lean();

  const customerIds = [...new Set(
    transactions
      .map((transaction) => transaction.customerId?.toString())
      .filter(isValidObjectId)
  )];
  const branchIds = [...new Set(
    transactions
      .map((transaction) => transaction.branchId?.toString())
      .filter(isValidObjectId)
  )];
  const staffIds = [...new Set(
    transactions
      .map((transaction) => transaction.createdBy?.toString())
      .filter(isValidObjectId)
  )];

  const [customers, branches, staffList] = await Promise.all([
    Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone').lean(),
    Branch.find({ _id: { $in: branchIds } }).select('_id name').lean(),
    Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean(),
  ]);

  const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
  const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
  const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

  return transactions.map((transaction) => ({
    _id: transaction._id,
    customerName: formatCustomerName(customerMap.get(transaction.customerId?.toString()) || null),
    narration: transaction.narration,
    amount: Number(transaction.amount || 0),
    date: transaction.createdAt,
    branchName: branchMap.get(transaction.branchId?.toString())?.name || 'N/A',
    staffName: formatStaffName(staffMap.get(transaction.createdBy?.toString()) || null),
  }));
}


async function getAllDSAccountCharge(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Charge', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
       // Filter by date if provided or default to today
       const endDate = date ? new Date(date) : new Date();
       endDate.setHours(23, 59, 59, 999);
       query.createdAt = buildCumulativeCreatedAtQuery(date);
     
       // Filter by branch if provided
       if (branchId) {
         query.branchId = branchId;
       }
    const transactions = await AccountTransaction.find(query);
    
   // Sum up all charge amounts directly
   const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
    
    return totalBalance;
}

async function getAllSBAccount(date = null, branchId = null) {
  try {
    let query = {}; // base query for DSAccount

    // Filter by date if provided or default to today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // Filter by branchId if provided
    if (branchId) {
      query.branchId = branchId;
    }

    // Aggregate total contribution
    const result = await SBAccount.aggregate([
      { $match: query },
      {
        $group: {
          _id: null,
          balance: { $sum: "$balance" }
        }
      }
    ]);

    return result[0]?.balance || 0;
  } catch (error) {
    console.error("Error calculating total DSAccount contribution:", error);
    throw new Error("Failed to calculate total DSAccount contribution");
  }
}
async function getAllFDAccount(date = null, branchId = null) {
  try {
    const query = {
      status: { $in: ['Active', 'Matured'] } // ✅ Correct way to match multiple values
    };

    // ✅ Use the end of the given date or today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // ✅ Add branch filter if provided
    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await FDAccount.find(query);

    // ✅ Sum up fdamounts safely
    const totalBalance = transactions.reduce((sum, tx) => sum + (tx.fdamount || 0), 0);

    return totalBalance;

  } catch (error) {
    console.error("Error fetching FD accounts:", error);
    return 0; // ✅ Return 0 directly instead of assigning
  }
}

async function getAllFDInterestIncome(date = null, branchId = null) {
  try {
    const query = {
      status: { $in: ['Active', 'Matured'] } // ✅ Correct way to match multiple values
    };

    // Set end of the provided date or today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // Filter by branch if branchId is provided
    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await FDAccount.find(query);

    const totalBalance = transactions.reduce((sum, tx) => sum + (tx.incomeInterest || 0), 0);

    return totalBalance
  } catch (error) {
    console.error("Error fetching FD accounts:", error);
    return totalBalance = 0
  }
}
async function getAllFDInterestExpense(date = null, branchId = null) {
  try {
    const query = {
      status: { $in: ['Active', 'Matured'] } // ✅ Correct way to match multiple values
    };

    // Set end of the provided date or today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // Filter by branch if branchId is provided
    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await FDAccount.find(query);

    const totalBalance = transactions.reduce((sum, tx) => sum + (tx.expenseInterest || 0), 0);

    return totalBalance
  } catch (error) {
    console.error("Error fetching FD accounts:", error);
    return totalBalance = 0
  }
}
async function getAllFDTransaction(date = null, branchId = null) {
  try {
    // Set date filter
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);

    // Build match query
    const match = {
      createdAt: { $lte: endDate }
    };

    if (branchId) {
      match.branchId = branchId;
    }

    // Use aggregation to add sort priority and sort accordingly
    const transactions = await FDAccount.aggregate([
      { $match: match },
      {
        $addFields: {
          statusOrder: {
            $switch: {
              branches: [
                { case: { $eq: ["$status", "Matured"] }, then: 1 },
                { case: { $eq: ["$status", "Active"] }, then: 2 },
              ],
              default: 3
            }
          }
        }
      },
      { $sort: { statusOrder: 1} }, // Sort by statusOrder, then by date
    ]);

    // Manually populate if needed (Mongoose's .aggregate doesn't populate)
    const populatedTransactions = await FDAccount.populate(transactions, [
      { path: 'createdBy', model: 'Staff' },
      { path: 'branchId', model: 'Branch' },
      { path: 'customerId', model: 'Customer' }
    ]);

    return populatedTransactions;
  } catch (error) {
    console.error("Error fetching FD accounts:", error);
    return [];
  }
}

async function getAllFDPackage(date = null, branchId = null) {
  try {
    const query = {};

    // Set end of the provided date or today
    const endDate = date ? new Date(date) : new Date();
    endDate.setHours(23, 59, 59, 999);
    query.createdAt = buildCumulativeCreatedAtQuery(date);

    // Filter by branch if branchId is provided
    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await FDAccount.find(query);
    const count = transactions.length;

    // const totalBalance = transactions.reduce((sum, tx) => sum + (tx.fdamount || 0), 0);

    return count
  } catch (error) {
    console.error("Error fetching FD accounts:", error);
    return { totalBalance: 0, count: 0 };
  }
}

async function getAllSBAccountWithdrawal(date = null, branchId = null) {
    let query = { package: 'SB', direction: 'Debit' };

     // Filter by date if provided or default to today
     const endDate = date ? new Date(date) : new Date();
     endDate.setHours(23, 59, 59, 999);
     query.createdAt = buildCumulativeCreatedAtQuery(date);

    if (branchId) {
        query.branchId = branchId;
    }


    const transactions = await AccountTransaction.find(query);

    // Sum up all withdrawal amounts directly
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;

    return totalBalance;
}
async function getAllSBandDSAccount(date = null, branchId = null) {
    
  const DS = await getAllDSAccount(date,branchId)
  const SB = await getAllSBAccount(date,branchId)
  const FD = await getAllFDAccount(date,branchId)
  const totalContribution = DS + SB + FD
    
    return totalContribution;
}
async function getAllDailyDSAccount(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Credit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
   // Filter by date if provided or default to today
   const targetDate = date ? new Date(date) : new Date();

   // Set start of day
   const startDate = new Date(targetDate);
   startDate.setHours(0, 0, 0, 0);
   
   // Set end of day
   const endDate = new Date(targetDate);
   endDate.setHours(23, 59, 59, 999);
   
   query.createdAt = buildDailyCreatedAtQuery(date);
   
    
    if (branchId) {
        query.branchId = branchId;
    }
    const transactions = await AccountTransaction.find(query);
    
 // Sum up all withdrawal amounts directly
 const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
   // Step 2: Get reversal total
    const reversalTotal = await getDailyReversalTotal(date, branchId);

    // Step 3: Subtract reversals
    const totalBalance1 = totalBalance - reversalTotal;

    return totalBalance1;
    
    // Calculate the sum of the latest balances
    // const totalBalance = Array.from(balanceMap.values()).reduce((sum, balance) => sum + balance, 0);
    //  const dswithdrawal = await getAllDailyDSAccountWithdrawalByDate(date,branchId) ;
    //  const charge = await getAllDailyDSAccountChargeByDate(date,branchId);
 

    // const Withdrawal = dswithdrawal + charge
    
    // return totalBalance;
}

// Function to fetch and calculate reversal total
async function getReversalTotal(date = null, branchId = null) {
  let query = { 
  package: 'DS', 
  direction: 'Debit', 
  narration: 'Reversal',
  excludeFromStaffStats: STAFF_STATS_QUERY_FILTER
};

    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);

    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);

    query.createdAt = buildDailyCreatedAtQuery(date);

    if (branchId) {
        query.branchId = branchId;
    }

    // Only fetch reversal transactions
    // query.narration = { $regex: /^reversal$/i }; // case-insensitive match

    const reversalTransactions = await AccountTransaction.find(query);
    const reversalTotal = reversalTransactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
    return reversalTotal;
}
async function getDailyReversalTotal(date = null, branchId = null) {
  let query = { 
  package: 'DS', 
  direction: { $in: ['Debit', 'Credit'] }, 
  narration: 'Reversal',
  excludeFromStaffStats: STAFF_STATS_QUERY_FILTER
};

    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);

    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);

    query.createdAt = buildDailyCreatedAtQuery(date);

    if (branchId) {
        query.branchId = branchId;
    }

    // Only fetch reversal transactions
    // query.narration = { $regex: /^reversal$/i }; // case-insensitive match

    const reversalTransactions = await AccountTransaction.find(query);
    const reversalTotal = reversalTransactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
    return reversalTotal;
}
async function getAllDailyFDAccount(date = null, branchId = null) {
    let query = { package: 'FD', direction: 'Credit' };
   // Filter by date if provided or default to today
   const targetDate = date ? new Date(date) : new Date();

   // Set start of day
   const startDate = new Date(targetDate);
   startDate.setHours(0, 0, 0, 0);
   
   // Set end of day
   const endDate = new Date(targetDate);
   endDate.setHours(23, 59, 59, 999);
   
   query.createdAt = buildDailyCreatedAtQuery(date);
   
    
    if (branchId) {
        query.branchId = branchId;
    }
    const transactions = await AccountTransaction.find(query);
    
 // Sum up all withdrawal amounts directly
 const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
    
    // Calculate the sum of the latest balances
    // const totalBalance = Array.from(balanceMap.values()).reduce((sum, balance) => sum + balance, 0);
    //  const dswithdrawal = await getAllDailyDSAccountWithdrawalByDate(date,branchId) ;
    //  const charge = await getAllDailyDSAccountChargeByDate(date,branchId);
 

    // const Withdrawal = dswithdrawal + charge
    
    return totalBalance;
}
async function getAllDailyDSAccountCharge(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Charge', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
    query.createdAt = buildDailyCreatedAtQuery(date);
    
    if (branchId) {
        query.branchId = branchId;
    }
    const transactions = await AccountTransaction.find(query);
    
    // Sort transactions by createdAt in ascending order
    transactions.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    
    // Use a Map to store the latest balance for each accountTypeId
    const balanceMap = new Map();
    
    transactions.forEach(tx => {
        balanceMap.set(tx.accountTypeId, tx.amount);
    });
    
    // Calculate the sum of the latest balances
    const totalBalance = Array.from(balanceMap.values()).reduce((sum, amount) => sum + amount, 0);
    
    return totalBalance;
}
async function getAllDailyDSAccountWithdrawal(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Debit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
    
    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
    if (branchId) {
        query.branchId = branchId;
    }
    // Get all matching debit transactions
    const transactions = await AccountTransaction.find(query);
  
    // Calculate the total amount of all debit transactions
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);

      const reversalTotal = await getReversalTotal(date, branchId);
    // Step 3: Subtract reversals
    const totalBalance1 = totalBalance - reversalTotal;
    // console.log("LLLLL",transactions)

    return totalBalance1;
  
    // return totalBalance;
}
async function getAllDailyDSAccountChargeByDate(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Charge', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
    
   
    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
  
    // Filter by branch if provided
    if (branchId) {
      query.branchId = branchId;
    }
    // Get all matching debit transactions
    const transactions = await AccountTransaction.find(query);
  
    // Calculate the total amount of all debit transactions
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
    
    return totalBalance;
}
async function getAllDailyDSAccountWithdrawalByDate(date = null, branchId = null) {
    let query = { package: 'DS', direction: 'Debit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
  
    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
  
    // Filter by branch if provided
    if (branchId) {
      query.branchId = branchId;
    }
  
    // Get all matching debit transactions
    const transactions = await AccountTransaction.find(query);
  
    // Calculate the total amount of all debit transactions
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  
    return totalBalance;
  }
  


async function getAllDailySBAccount(date = null, branchId = null) {
    let query = buildStaffSBContributionQuery();
    // Filter by date if provided or default to today
    const targetDate = date ? new Date(date) : new Date();
 
    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
     
     if (branchId) {
         query.branchId = branchId;
     }
     const transactions = await AccountTransaction.find(query);
    // return transactions
     // Sum up all withdrawal amounts directly
     const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0) || 0;
    //   const sbwithdrawal = await getAllDailySBAccountWithdrawalByDate(date,branchId) ;
     
     return totalBalance  ;
}

async function getAllDailySBAccountWithdrawal(date = null, branchId = null) {
    
    let query = { package: 'SB', direction: 'Debit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
  
    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
  
    // Filter by branch if provided
    if (branchId) {
      query.branchId = branchId;
    }
  
    // Get all matching debit transactions
    const transactions = await AccountTransaction.find(query);
  
    // Calculate the total amount of all debit transactions
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  
    return totalBalance;
}
async function getAllDailySBAccountWithdrawalByDate(date = null, branchId = null) {
    let query = { package: 'SB', direction: 'Debit', excludeFromStaffStats: STAFF_STATS_QUERY_FILTER };
  
    const targetDate = date ? new Date(date) : new Date();

    // Set start of day
    const startDate = new Date(targetDate);
    startDate.setHours(0, 0, 0, 0);
    
    // Set end of day
    const endDate = new Date(targetDate);
    endDate.setHours(23, 59, 59, 999);
    
    query.createdAt = buildDailyCreatedAtQuery(date);
    
  
    // Filter by branch if provided
    if (branchId) {
      query.branchId = branchId;
    }
  
    // Get all matching debit transactions
    const transactions = await AccountTransaction.find(query);
  
    // Calculate the total amount of all debit transactions
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  
    return totalBalance;
}
async function getSBAccountIncome(date = null, branchId = null) {
    const query = {
      package: 'SB',
      direction: { $in: ['Credit', 'Debit'] },
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    if (branchId) {
      query.branchId = branchId;
    }
  
    const transactions = await SureBankAccount.find(query);
  
    const totalBalance = transactions.reduce((sum, tx) => sum + (tx.direction === 'Debit' ? -Number(tx.amount || 0) : Number(tx.amount || 0)), 0);
  
    return totalBalance;
  }
  

async function getDSAccountIncome(date = null, branchId = null) {
    const query = {
      package: 'DS',
      direction: 'Credit',
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    if (branchId) {
      query.branchId = branchId;
    }
  
    const transactions = await SureBankAccount.find(query);
  
    const totalBalance1 = transactions.reduce((sum, tx) => sum + tx.amount, 0);

    const dsIncomeReversal = await getDSAccountIncomeReversal(date,branchId)

    const totalBalance = totalBalance1 - dsIncomeReversal
  
    return totalBalance;
  }
async function getDSAccountIncomeReversal(date = null, branchId = null) {
    const query = {
      package: 'DS',
      direction: 'Debit',
      narration: 'DS Charge Reversal',
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    if (branchId) {
      query.branchId = branchId;
    }
  
    const transactions = await SureBankAccount.find(query);
  
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  
    return totalBalance;
  }
async function getFDAccountIncome(date = null, branchId = null) {
    const query = {
      package: 'FD',
      direction: 'Credit',
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    if (branchId) {
      query.branchId = branchId;
    }
  
    const transactions = await SureBankAccount.find(query);
  
    const totalBalance = transactions.reduce((sum, tx) => sum + tx.amount, 0);
  
    return totalBalance;
  }
  
async function getAllSBandDSIncome(date = null, branchId = null) {

    const DS = await getDSAccountIncome(date,branchId)
    const SB = await getSBAccountIncome(date,branchId)
    const FD = await getFDAccountIncome(date,branchId)
    const ecommerce = await getEcommerceIncome(date,branchId)
    const totalContribution = DS + SB + FD + ecommerce

      return totalContribution;
  }

async function getAllDailySBandDSAccount(date = null, branchId = null) {

  const DS = await getAllDailyDSAccount(date,branchId)
  const SB = await getAllDailySBAccount(date,branchId)
  const FD = await getAllDailyFDAccount(date,branchId)
  const totalContribution = DS + SB + FD
    
    return totalContribution;
}

async function getAllDSAccountPackage(date = null, branchId = null) {
    const query = {
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    // Optionally filter by branch
    if (branchId) {
      query.branchId = branchId;
    }
  
    // Count matching documents
    const countPackage = await DSAccount.countDocuments(query);
    return countPackage;
  }
  
  
async function getAllSBAccountPackage(date = null, branchId = null) {
    const query = {
      createdAt: buildCumulativeCreatedAtQuery(date),
    };
  
    // Optionally filter by branch
    if (branchId) {
      query.branchId = branchId;
    }
  
    return getSBPackageItemSummary(SBAccount, query);
}
async function getAllAccountPackage(date = null, branchId = null) {
const sbPackage = await getAllSBAccountPackage(date,branchId)    
const dsPackage = await getAllDSAccountPackage(date,branchId)    
const fdPackage = await getAllFDPackage(date,branchId)    
const packages = getSBPackageCountValue(sbPackage) + dsPackage + fdPackage
    return packages 
}
async function getAllExpenditure(date = null, branchId = null) {
    const query = {
      createdAt: buildCumulativeCreatedAtQuery(date),
      status: 1, // Only fetch active expenditures
    };
  
    // Optionally filter by branch
    if (branchId) {
      query.branchId = branchId;
    }
  
    // Count matching documents
    const expenditures = await Expenditure.find(query);
  
    const totalExpenditure = expenditures.reduce((sum, tx) => sum + tx.amount, 0);
    const bonusExpense = await getBonusExpense(date, branchId);
  
    return totalExpenditure + bonusExpense;
}

async function getBonusExpense(date = null, branchId = null, type = null) {
  if (type === 'first_login') {
    return getFirstLoginBonusExpense(date, branchId);
  }
  if (type === 'referral') {
    return getReferralIncentiveExpense(date, branchId);
  }
  if (type === 'transaction') {
    return getTransactionBonusLedgerExpense(date, branchId);
  }

  if (!type) {
    const [firstLoginExpense, transactionExpense, referralExpense] = await Promise.all([
      getFirstLoginBonusExpense(date, branchId),
      getTransactionBonusExpense(date, branchId),
      getReferralIncentiveExpense(date, branchId),
    ]);
    return firstLoginExpense + transactionExpense + referralExpense;
  }

  const query = {
    creditedAt: buildCumulativeCreatedAtQuery(date),
  };

  if (branchId) {
    query.branchId = branchId;
  }

  if (type) {
    query.type = type;
  }

  const result = await BonusLedger.aggregate([
    { $match: query },
    { $group: { _id: null, amount: { $sum: '$amount' } } },
  ]);

  return result[0]?.amount || 0;
}

const buildTransactionBonusLedgerQuery = (date = null, branchId = null) => {
  const query = {
    type: 'transaction',
    creditedAt: buildCumulativeCreatedAtQuery(date),
    $or: [
      { narration: { $regex: ECOMMERCE_DEPOSIT_NARRATION_PATTERN } },
      { narration: '' },
      { narration: null },
      { narration: { $exists: false } },
    ],
  };

  if (branchId) {
    query.branchId = branchId;
  }

  return query;
};

async function getTransactionBonusLedgerExpense(date = null, branchId = null) {
  const result = await BonusLedger.aggregate([
    { $match: buildTransactionBonusLedgerQuery(date, branchId) },
    {
      $group: {
        _id: {
          $cond: [
            { $gt: [{ $strLenCP: { $ifNull: ['$transactionRef', ''] } }, 0] },
            '$transactionRef',
            '$_id',
          ],
        },
        amount: { $first: '$amount' },
      },
    },
    { $group: { _id: null, amount: { $sum: '$amount' } } },
  ]);

  return result[0]?.amount || 0;
}

const getFirstLoginBonusExpense = async (date = null, branchId = null) => (
  getCustomerFirstLoginBonusExpense(date, branchId)
);

const getTransactionBonusExpense = async (date = null, branchId = null) => {
  await safelyCreditPendingTransactionBonuses();

  const [ledgerExpense, fallbackExpense] = await Promise.all([
    getTransactionBonusLedgerExpense(date, branchId),
    getUnledgeredTransactionBonusExpense(date, branchId),
  ]);

  return ledgerExpense + fallbackExpense;
};

async function getReferralIncentiveExpense(date = null, branchId = null) {
  await safelyCreditPendingSBReferralIncentives();

  const query = {
    incentiveType: 'sb_qualification',
    creditedAt: buildCumulativeCreatedAtQuery(date),
  };

  if (!branchId) {
    const result = await ReferralLedger.aggregate([
      { $match: query },
      { $group: { _id: null, amount: { $sum: '$amount' } } },
    ]);
    return result[0]?.amount || 0;
  }

  const ledgers = await ReferralLedger.find(query).select('beneficiaryCustomerId branchId amount').lean();
  if (ledgers.length === 0) return 0;

  const customerIds = [...new Set(
    ledgers
      .filter((ledger) => !ledger.branchId)
      .map((ledger) => String(ledger.beneficiaryCustomerId || ''))
      .filter(Boolean)
  )];
  const customers = customerIds.length
    ? await Customer.find({ _id: { $in: customerIds } }).select('_id branchId').lean()
    : [];
  const customerBranchMap = new Map(customers.map((customer) => [customer._id.toString(), String(customer.branchId || '')]));

  return ledgers.reduce((sum, ledger) => {
    const resolvedBranchId = String(ledger.branchId || customerBranchMap.get(String(ledger.beneficiaryCustomerId || '')) || '');
    return resolvedBranchId === String(branchId) ? sum + Number(ledger.amount || 0) : sum;
  }, 0);
}

async function getCustomerFirstLoginBonusExpense(date = null, branchId = null) {
  const query = {
    loginBonusCredited: true,
    loginBonusCreditedAt: buildCumulativeCreatedAtQuery(date),
  };

  if (branchId) {
    query.branchId = branchId;
  }

  const result = await Customer.aggregate([
    { $match: query },
    { $group: { _id: null, amount: { $sum: '$loginBonusTotalEarned' } } },
  ]);

  return result[0]?.amount || 0;
}

async function getUnledgeredTransactionBonusExpense(date = null, branchId = null) {
  const setting = await ReferralSetting.findOne({ key: 'default' }).lean();
  const percentage = Number(setting?.transactionBonusPercentage || 0);
  if (!setting?.transactionBonusEnabled || percentage <= 0) return 0;

  const [transactions, ledgers] = await Promise.all([
    AccountTransaction.find(buildEcommerceDepositTransactionQuery({ date, branchId }))
      .select('_id transactionRef amount narration')
      .lean(),
    BonusLedger.find(buildTransactionBonusLedgerQuery(date, branchId))
      .select('transactionRef amount')
      .lean(),
  ]);

  const ledgerRefs = new Set(
    ledgers
      .map((ledger) => String(ledger.transactionRef || '').trim())
      .filter(Boolean)
  );
  let legacyLedgerAmount = ledgers
    .filter((ledger) => !String(ledger.transactionRef || '').trim())
    .reduce((sum, ledger) => sum + Number(ledger.amount || 0), 0);

  return transactions.reduce((sum, transaction) => {
    const transactionRef = String(transaction.transactionRef || transaction._id || '').trim();
    const expectedBonus = Math.round(((Number(transaction.amount || 0) * percentage) / 100) * 100) / 100;
    if (expectedBonus <= 0 || (transactionRef && ledgerRefs.has(transactionRef))) return sum;
    if (legacyLedgerAmount >= expectedBonus) {
      legacyLedgerAmount -= expectedBonus;
      return sum;
    }
    return sum + expectedBonus;
  }, 0);
}

async function getCustomerTransactionBonusExpense(date = null, branchId = null) {
  const query = {
    transactionBonusTotalEarned: { $gt: 0 },
  };
  if (hasDateFilter(date)) {
    query.transactionBonusLastCreditedAt = buildCumulativeCreatedAtQuery(date);
  }

  if (branchId) {
    query.branchId = branchId;
  }

  const result = await Customer.aggregate([
    { $match: query },
    { $group: { _id: null, amount: { $sum: '$transactionBonusTotalEarned' } } },
  ]);

  return result[0]?.amount || 0;
}

async function getFirstLoginBonusExpenseReport(date = null, branchId = null) {
  const query = {
    loginBonusCredited: true,
    loginBonusCreditedAt: buildCumulativeCreatedAtQuery(date),
  };

  if (branchId) {
    query.branchId = branchId;
  }

  const customers = await Customer.find(query)
    .select('_id firstName lastName phone branchId accountManagerId loginBonusTotalEarned loginBonusCreditedAt')
    .sort({ loginBonusCreditedAt: -1, createdAt: -1 })
    .lean();

  const branchIds = [...new Set(customers.map((customer) => String(customer.branchId || '')).filter(Boolean))];
  const staffIds = [...new Set(customers.map((customer) => String(customer.accountManagerId || '')).filter(isValidObjectId))];
  const [branches, staffList] = await Promise.all([
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).select('_id name').lean() : [],
    staffIds.length ? Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean() : [],
  ]);
  const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
  const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

  return customers.map((customer) => ({
    _id: `first-login-${customer._id}`,
    customerName: formatCustomerName(customer),
    phone: customer.phone || 'N/A',
    bonusType: 'First Login Bonus',
    amount: Number(customer.loginBonusTotalEarned || 0),
    date: customer.loginBonusCreditedAt,
    branchName: branchMap.get(String(customer.branchId || ''))?.name || 'N/A',
    staffName: formatStaffName(staffMap.get(String(customer.accountManagerId || '')) || null),
  }));
}

async function getTransactionBonusExpenseReport(date = null, branchId = null) {
  await safelyCreditPendingTransactionBonuses();

  const query = buildTransactionBonusLedgerQuery(date, branchId);

  const ledgers = await BonusLedger.find(query)
    .sort({ creditedAt: -1, createdAt: -1 })
    .lean();

  const ledgerCustomerIds = [...new Set(ledgers.map((ledger) => String(ledger.customerId || '')).filter(Boolean))];
  const uniqueLedgers = [];
  const seenLedgerKeys = new Set();
  ledgers.forEach((ledger) => {
    const referenceKey = String(ledger.transactionRef || '').trim();
    const fallbackKey = `${ledger.customerId || ''}:${ledger.depositAmount || 0}:${ledger.amount || 0}:${new Date(ledger.creditedAt || ledger.createdAt || 0).getTime()}`;
    const ledgerKey = referenceKey || fallbackKey;
    if (seenLedgerKeys.has(ledgerKey)) return;
    seenLedgerKeys.add(ledgerKey);
    uniqueLedgers.push(ledger);
  });

  const customerIds = [...new Set(ledgerCustomerIds)];
  const branchIds = [...new Set(uniqueLedgers.map((ledger) => String(ledger.branchId || '')).filter(Boolean))];
  const staffIds = [...new Set(uniqueLedgers.map((ledger) => String(ledger.accountManagerId || '')).filter(isValidObjectId))];

  const [customers, branches, staffList] = await Promise.all([
    customerIds.length ? Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone').lean() : [],
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).select('_id name').lean() : [],
    staffIds.length ? Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean() : [],
  ]);

  const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
  const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
  const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

  const ledgerRows = uniqueLedgers.map((ledger) => ({
    _id: ledger._id,
    customerName: formatCustomerName(customerMap.get(String(ledger.customerId || '')) || null),
    phone: customerMap.get(String(ledger.customerId || ''))?.phone || 'N/A',
    bonusType: 'Transaction Bonus',
    amount: Number(ledger.amount || 0),
    depositAmount: Number(ledger.depositAmount || 0),
    percentage: Number(ledger.percentage || 0),
    date: ledger.creditedAt || ledger.createdAt,
    branchName: branchMap.get(String(ledger.branchId || ''))?.name || 'N/A',
    staffName: formatStaffName(staffMap.get(String(ledger.accountManagerId || '')) || null),
  }));

  return ledgerRows.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

async function getReferralIncentiveExpenseReport(date = null, branchId = null) {
  await safelyCreditPendingSBReferralIncentives();

  const query = {
    incentiveType: 'sb_qualification',
    creditedAt: buildCumulativeCreatedAtQuery(date),
  };

  if (branchId) {
    query.$or = [
      { branchId },
      { branchId: { $in: ['', null] } },
      { branchId: { $exists: false } },
    ];
  }

  const ledgers = await ReferralLedger.find(query)
    .sort({ creditedAt: -1, createdAt: -1 })
    .lean();

  const beneficiaryIds = [...new Set(ledgers.map((ledger) => String(ledger.beneficiaryCustomerId || '')).filter(Boolean))];
  const buyerIds = [...new Set(ledgers.map((ledger) => String(ledger.buyerCustomerId || '')).filter(Boolean))];
  const customerIds = [...new Set([...beneficiaryIds, ...buyerIds])];
  const staffIds = [...new Set(ledgers.map((ledger) => String(ledger.accountManagerId || '')).filter(isValidObjectId))];
  const branchIds = [...new Set(ledgers.map((ledger) => String(ledger.branchId || '')).filter(Boolean))];

  const [customers, branches, staffList] = await Promise.all([
    customerIds.length ? Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone branchId accountManagerId').lean() : [],
    branchIds.length ? Branch.find({ _id: { $in: branchIds } }).select('_id name').lean() : [],
    staffIds.length ? Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean() : [],
  ]);

  const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
  const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
  const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

  return ledgers
    .map((ledger) => {
      const beneficiary = customerMap.get(String(ledger.beneficiaryCustomerId || '')) || null;
      const buyer = customerMap.get(String(ledger.buyerCustomerId || '')) || null;
      const resolvedBranchId = String(ledger.branchId || beneficiary?.branchId || '');

      if (branchId && resolvedBranchId !== String(branchId)) {
        return null;
      }

      return {
        _id: ledger._id,
        customerName: formatCustomerName(beneficiary),
        phone: beneficiary?.phone || 'N/A',
        bonusType: 'SB Referral Incentive',
        amount: Number(ledger.amount || 0),
        referredCustomerName: formatCustomerName(buyer),
        referredCustomerPhone: buyer?.phone || 'N/A',
        qualifyingAmount: Number(ledger.purchaseAmount || 0),
        date: ledger.creditedAt || ledger.createdAt,
        branchName: branchMap.get(resolvedBranchId)?.name || 'N/A',
        staffName: formatStaffName(staffMap.get(String(ledger.accountManagerId || beneficiary?.accountManagerId || '')) || null),
      };
    })
    .filter(Boolean);
}
const deleteExpenditure = async (expenditureId) => {
  try {
    const result = await Expenditure.findByIdAndUpdate(
      expenditureId,
      { status: 0 },
      { new: true } // return the updated document
    );

    if (!result) {
      throw new Error("Expenditure not found");
    }

    return result;
  } catch (error) {
    console.error("Error deleting expenditure:", error);
    throw new Error("Failed to delete expenditure");
  }
};

async function getProfit(date = null, branchId = null) {
    const [income, expenditure] = await Promise.all([
      getAllSBandDSIncome(date, branchId),
      getAllExpenditure(date, branchId),
    ]);

    return income - expenditure;
}
const getSBIncomeReport = async () => {
    try {
      const report = await SureBankAccount.find({ package: 'SB', direction: 'Credit' })
        .populate({
          path: 'customerId',
          populate: {
            path: 'branchId', 
            model: 'Branch'
          }
        });
  
      return report;
    } catch (error) {
      console.error('Error fetching SB income report:', error);
      throw new Error('Failed to retrieve SB income report');
    }
  };
const getDSIncomeReport = async () => {
    try {
      const report = await SureBankAccount.find({ package: 'DS' })
        .populate({
          path: 'customerId',
          populate: {
            path: 'branchId', 
            model: 'Branch'
          }
        });
  
      return report;
    } catch (error) {
      console.error('Error fetching DS income report:', error);
      throw new Error('Failed to retrieve SB income report');
    }
  };
const getExpenditureReport = async () => {
    try {
      const report = await Expenditure.find({status: 1})
        .populate({
          path: 'createdBy',
          populate: {
            path: 'branchId', 
            model: 'Branch'
          }
        }).sort({ createdAt: -1 });
  
      return report;
    } catch (error) {
      console.error('Error fetching DS income report:', error);
      throw new Error('Failed to retrieve SB income report');
    }
  };
  const getTransaction = async (createdBy) => {
    try {
      if (!createdBy) {
        throw new Error("createdBy is required");
      }
  
      // Fetch transactions and populate createdBy and customer details
      const transactions = await AccountTransaction.find(buildStaffTransactionHistoryQuery(createdBy))
        .populate({
          path: 'createdBy', // Populate createdBy to get branch details
          model: 'Staff'
        })
          .populate ({
            path: 'branchId',
            model: 'Branch',
          
        })
        .populate({
          path: 'customerId', // Populate customer details using customerId directly in AccountTransaction
          model: 'Customer',
        })
        .sort({ createdAt: -1 });
  
      return transactions;
    } catch (error) {
      console.error('Error fetching transactions:', error);
      throw new Error('Failed to retrieve transactions');
    }
  };
  const getOrder = async ({ page = 1, limit = 25, search = '' } = {}) => {
    const mongoose = require('mongoose');
    const normalizeOrderStatus = ({ status, paymentStatus }) => {
      const normalizedStatus = String(status || '').toLowerCase();
      const normalizedPaymentStatus = String(paymentStatus || '').toLowerCase();

      if (normalizedPaymentStatus === 'paid') {
        return 'paid';
      }

      if (['paid', 'sold'].includes(normalizedStatus)) {
        return 'paid';
      }

      return 'booked';
    };
    const getEcommerceProductName = (order, fallbackAccount) => {
      const itemNames = Array.isArray(order.items)
        ? order.items
            .map((item) => item?.productName || item?.name || '')
            .filter(Boolean)
        : [];

      if (itemNames.length > 0) {
        return itemNames.join(', ');
      }

      return fallbackAccount?.productName || 'E-Commerce Order';
    };
    const getEcommerceSellingPrice = (order, fallbackAccount) => {
      const totalAmount = Number(order.totalAmount || 0);
      if (totalAmount > 0) {
        return totalAmount;
      }

      return Number(fallbackAccount?.sellingPrice || 0);
    };

    const isValidObjectId = (value) => {
      if (!value) return false;
      if (typeof value !== 'string') return false;
      if (value === 'ECOMMERCE_SYSTEM' || value === '') return false;
      return mongoose.Types.ObjectId.isValid(value);
    };

    const safePage = Math.max(parseInt(page, 10) || 1, 1);
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 25, 1), 100);
    const trimmedSearch = search.trim().toLowerCase();

    try {
      const orderProjection = '_id customerId branchId accountManagerId productName sellingPrice status createdAt items';
      const sbAccountProjection = '_id customerId branchId accountManagerId productName productDescription sellingPrice status createdAt SBAccountNumber createdBy items';
      const ecommerceOrderProjection = '_id customerId branchId accountManagerId items totalAmount status paymentStatus createdAt SBAccountNumber';
      const [orders, sbAccounts, ecommerceOrders] = await Promise.all([
        Order.find({}).select(orderProjection).lean(),
        SBAccount.find({}).select(sbAccountProjection).lean(),
        EcommerceOrder.find({}).select(ecommerceOrderProjection).lean(),
      ]);

      const ecommerceSbAccountNumbers = new Set(
        ecommerceOrders
          .map((order) => order.SBAccountNumber)
          .filter(Boolean)
      );
      const sbAccountMap = new Map(
        sbAccounts
          .filter((account) => account.SBAccountNumber)
          .map((account) => [account.SBAccountNumber, account])
      );

      const normalizedEcommerceOrders = ecommerceOrders.flatMap((order) => {
        const fallbackAccount = order.SBAccountNumber
          ? sbAccountMap.get(order.SBAccountNumber)
          : null;
        const orderItems = Array.isArray(order.items) && order.items.length > 0
          ? order.items
          : [{
              _id: '',
              productName: getEcommerceProductName(order, fallbackAccount),
              subtotal: getEcommerceSellingPrice(order, fallbackAccount),
              fulfillmentStatus: order.status
            }];

        return orderItems.map((item, index) => ({
          _id: `${order._id}-${item._id || index}`,
          orderId: order._id,
          itemId: item._id || '',
          customerId: order.customerId,
          branchId: order.branchId,
          accountManagerId: order.accountManagerId || 'ECOMMERCE_SYSTEM',
          productName: item.productName || item.name || getEcommerceProductName(order, fallbackAccount),
          sellingPrice: Number(item.subtotal || 0) || getEcommerceSellingPrice(order, fallbackAccount),
          status: normalizeOrderStatus(order),
          itemFulfillmentStatus: item.fulfillmentStatus || 'pending',
          createdAt: order.createdAt,
        }));
      });

      const filteredSbAccounts = sbAccounts.filter((account) => {
        const isEcommerceDefaultAccount =
          account.createdBy === 'ECOMMERCE_SYSTEM' &&
          account.productDescription === 'Default SB Account for e-commerce customers';

        return !ecommerceSbAccountNumbers.has(account.SBAccountNumber) && !isEcommerceDefaultAccount;
      });

      const expandAccountItems = (accounts) => accounts.flatMap((account) => {
        const accountItems = Array.isArray(account.items) && account.items.length > 0
          ? account.items
          : [{
              _id: '',
              productName: account.productName,
              subtotal: account.sellingPrice,
              fulfillmentStatus: account.status
            }];

        return accountItems.map((item, index) => ({
          _id: `${account._id}-${item._id || item.productId || index}`,
          customerId: account.customerId,
          branchId: account.branchId,
          accountManagerId: account.accountManagerId,
          productName: item.productName || account.productName,
          sellingPrice: Number(item.subtotal || 0) || Number(account.sellingPrice || 0),
          status: normalizeOrderStatus(account),
          itemFulfillmentStatus: item.fulfillmentStatus || '',
          createdAt: account.createdAt,
        }));
      });

      const combined = [...expandAccountItems(orders), ...expandAccountItems(filteredSbAccounts), ...normalizedEcommerceOrders];
      const branchIds = [...new Set(
        combined
          .map((item) => item.branchId)
          .filter((value) => isValidObjectId(value))
      )];
      const customerIds = [...new Set(
        combined
          .map((item) => item.customerId)
          .filter((value) => isValidObjectId(value))
      )];
      const staffIds = [...new Set(
        combined
          .map((item) => item.accountManagerId)
          .filter((value) => isValidObjectId(value))
      )];

      const [branches, customers, staffList] = await Promise.all([
        Branch.find({ _id: { $in: branchIds } }).select('_id name').lean(),
        Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName').lean(),
        Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean(),
      ]);

      const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
      const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
      const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

      const normalizedItems = combined.map((item) => {
        const customer = customerMap.get(item.customerId?.toString()) || null;
        const branch = branchMap.get(item.branchId?.toString()) || null;
        let accountManager = item.accountManagerId;

        if (isValidObjectId(item.accountManagerId)) {
          accountManager = staffMap.get(item.accountManagerId.toString()) || item.accountManagerId;
        }

        return {
          _id: item._id,
          customerId: customer,
          branchId: branch,
          accountManagerId: accountManager,
          productName: item.productName,
          sellingPrice: item.sellingPrice,
          status: normalizeOrderStatus(item),
          itemFulfillmentStatus: item.itemFulfillmentStatus || '',
          createdAt: item.createdAt,
        };
      });

      const filteredItems = trimmedSearch
        ? normalizedItems.filter((item) => {
            const customerName = `${item.customerId?.firstName || ''} ${item.customerId?.lastName || ''}`.trim().toLowerCase();
            const branchName = (item.branchId?.name || '').toLowerCase();
            const productName = (item.productName || '').toLowerCase();
            const status = (item.status || '').toLowerCase();

            return (
              customerName.includes(trimmedSearch) ||
              branchName.includes(trimmedSearch) ||
              productName.includes(trimmedSearch) ||
              status.includes(trimmedSearch)
            );
          })
        : normalizedItems;

      const statusPriority = {
        booked: 0,
        paid: 1,
      };

      filteredItems.sort((a, b) => {
        const priorityA = statusPriority[a.status] ?? 99;
        const priorityB = statusPriority[b.status] ?? 99;

        if (priorityA !== priorityB) {
          return priorityA - priorityB;
        }

        return new Date(b.createdAt) - new Date(a.createdAt);
      });

      const total = filteredItems.length;
      const items = filteredItems.slice((safePage - 1) * safeLimit, safePage * safeLimit);

      return {
        items,
        total,
        page: safePage,
        limit: safeLimit,
        totalPages: Math.max(Math.ceil(total / safeLimit), 1),
      };
    } catch (error) {
      console.error('Error fetching data:', error);
      throw new Error('Failed to retrieve orders');
    }
  };
  
  
  

async function getEcommerceIncome(date = null, branchId = null) {
  try {
    const query = {
      package: 'ECOMMERCE',
      direction: 'Credit',
      createdAt: buildCumulativeCreatedAtQuery(date),
    };

    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await SureBankAccount.find(query).select('amount').lean();
    return transactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  } catch (error) {
    console.error("Error calculating ecommerce income:", error);
    return 0;
  }
}

async function getDailyEcommerceIncome(date = null, branchId = null) {
  try {
    const query = {
      package: 'ECOMMERCE',
      direction: 'Credit',
      createdAt: buildDailyCreatedAtQuery(date),
    };

    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await SureBankAccount.find(query).select('amount').lean();
    return transactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  } catch (error) {
    console.error("Error calculating daily ecommerce income:", error);
    return 0;
  }
}

async function getEcommerceIncomeReport(date = null, branchId = null) {
  try {
    const query = {
      package: 'ECOMMERCE',
      direction: 'Credit',
    };

    query.createdAt = buildCumulativeCreatedAtQuery(date);

    if (branchId) {
      query.branchId = branchId;
    }

    const transactions = await SureBankAccount.find(query)
      .populate({ path: 'customerId', model: 'Customer' })
      .sort({ createdAt: -1 });

    return transactions.map((transaction) => {
      const narration = transaction.narration || '';
      const orderMatch = narration.match(/ECOMMERCE_ITEM_PROFIT_([^_]+)_/);
      const productMatch = narration.match(/Profit on (.+)$/);

      return {
        _id: transaction._id,
        orderNumber: orderMatch?.[1] || 'N/A',
        customerName: formatCustomerName(transaction.customerId),
        productNames: productMatch?.[1] || narration,
        profit: Number(transaction.amount || 0),
        soldDate: transaction.createdAt,
        branchId: transaction.branchId
      };
    });
  } catch (error) {
    console.error("Error fetching ecommerce income report:", error);
    return [];
  }
}

async function getEcommerceDeposit(date = null, branchId = null) {
  try {
    const query = buildEcommerceDepositTransactionQuery({ date, branchId });
    const transactions = await AccountTransaction.find(query).select('amount').lean();
    return transactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  } catch (error) {
    console.error('Error calculating ecommerce deposit:', error);
    return 0;
  }
}

async function getEcommerceDepositReport(date = null, branchId = null) {
  try {
    const query = buildEcommerceDepositTransactionQuery({ date, branchId });
    const transactions = await AccountTransaction.find(query)
      .sort({ createdAt: -1 })
      .lean();

    const customerIds = [...new Set(
      transactions
        .map((transaction) => transaction.customerId?.toString())
        .filter(isValidObjectId)
    )];
    const branchIds = [...new Set(
      transactions
        .map((transaction) => transaction.branchId?.toString())
        .filter(isValidObjectId)
    )];
    const staffIds = [...new Set(
      transactions
        .map((transaction) => transaction.createdBy?.toString())
        .filter(isValidObjectId)
    )];

    const [customers, branches, staffList] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone').lean(),
      Branch.find({ _id: { $in: branchIds } }).select('_id name').lean(),
      Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean(),
    ]);

    const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
    const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
    const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));

    return transactions.map((transaction) => ({
      _id: transaction._id,
      customerName: formatCustomerName(customerMap.get(transaction.customerId?.toString()) || null),
      narration: transaction.narration,
      amount: Number(transaction.amount || 0),
      date: transaction.createdAt,
      branchName: branchMap.get(transaction.branchId?.toString())?.name || 'N/A',
      staffName: formatStaffName(staffMap.get(transaction.createdBy?.toString()) || null),
    }));
  } catch (error) {
    console.error('Error fetching ecommerce deposit report:', error);
    return [];
  }
}

async function getEcommerceDSDeposit(date = null, branchId = null) {
  try {
    const query = buildEcommerceDSDepositTransactionQuery({ date, branchId });
    const transactions = await AccountTransaction.find(query).select('amount').lean();
    return transactions.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
  } catch (error) {
    console.error('Error calculating ecommerce DS deposit:', error);
    return 0;
  }
}

async function getEcommerceDSDepositReport(date = null, branchId = null) {
  try {
    const query = buildEcommerceDSDepositTransactionQuery({ date, branchId });
    const transactions = await AccountTransaction.find(query)
      .sort({ createdAt: -1 })
      .lean();

    const customerIds = [...new Set(
      transactions
        .map((transaction) => transaction.customerId?.toString())
        .filter(isValidObjectId)
    )];
    const branchIds = [...new Set(
      transactions
        .map((transaction) => transaction.branchId?.toString())
        .filter(isValidObjectId)
    )];
    const staffIds = [...new Set(
      transactions
        .map((transaction) => transaction.createdBy?.toString())
        .filter(isValidObjectId)
    )];
    const accountTypeIds = [...new Set(
      transactions
        .map((transaction) => transaction.accountTypeId?.toString())
        .filter(isValidObjectId)
    )];

    const [customers, branches, staffList, dsAccounts] = await Promise.all([
      Customer.find({ _id: { $in: customerIds } }).select('_id firstName lastName phone').lean(),
      Branch.find({ _id: { $in: branchIds } }).select('_id name').lean(),
      Staff.find({ _id: { $in: staffIds } }).select('_id firstName lastName').lean(),
      DSAccount.find({ _id: { $in: accountTypeIds } }).select('_id DSAccountNumber accountNumber accountType amountPerDay totalContribution').lean(),
    ]);

    const customerMap = new Map(customers.map((customer) => [customer._id.toString(), customer]));
    const branchMap = new Map(branches.map((branch) => [branch._id.toString(), branch]));
    const staffMap = new Map(staffList.map((staff) => [staff._id.toString(), staff]));
    const dsAccountMap = new Map(dsAccounts.map((account) => [account._id.toString(), account]));

    return transactions.map((transaction) => {
      const dsAccount = dsAccountMap.get(transaction.accountTypeId?.toString()) || null;

      return {
        _id: transaction._id,
        customerName: formatCustomerName(customerMap.get(transaction.customerId?.toString()) || null),
        narration: transaction.narration,
        amount: Number(transaction.amount || 0),
        balance: Number(transaction.balance || 0),
        date: transaction.createdAt,
        branchName: branchMap.get(transaction.branchId?.toString())?.name || 'N/A',
        staffName: formatStaffName(staffMap.get(transaction.createdBy?.toString()) || null),
        packageName: 'DS',
        dsAccountNumber: dsAccount?.DSAccountNumber || 'N/A',
        accountNumber: transaction.accountNumber || dsAccount?.accountNumber || 'N/A',
        accountType: dsAccount?.accountType || 'N/A',
        amountPerDay: Number(dsAccount?.amountPerDay || 0),
      };
    });
  } catch (error) {
    console.error('Error fetching ecommerce DS deposit report:', error);
    return [];
  }
}

const getNonPayingDSCustomers = async (period, branchId) => getDSNonPayingCustomers({ period, branchId });

const getNonPayingSBCustomers = async (period, branchId) => getSBNonPayingCustomers({ period, branchId });

  module.exports = {
    getAllAvailableBalance,
    getSBWalletBalance,
    getAllDSAccount,
    getAllDSAccountWithdrawal,
    getDSAccountWithdrawalReport,
    getAllFreeToWithdrawWithdrawal,
    getFreeToWithdrawWithdrawalReport,
    getAllDSAccountCharge,
    getAllSBAccount,
    getAllFDAccount,
    getAllFDInterestIncome,
    getAllFDInterestExpense,
    getAllFDTransaction,
    getAllFDPackage,
    getAllSBAccountWithdrawal,
    getAllDailyDSAccountChargeByDate,
    getAllDailyDSAccountWithdrawalByDate,
    getAllDailySBAccountWithdrawalByDate,
    getAllSBandDSAccount,
    getAllDailyDSAccount,
    getReversalTotal,
    getDailyReversalTotal,
    getAllDailyFDAccount,
    getAllDailyDSAccountCharge,
    getAllDailyDSAccountWithdrawal,
    getAllDailySBAccount,
    getAllDailySBAccountWithdrawal,
    getAllDailySBandDSAccount,
    getAllDSAccountPackage,
    getAllSBAccountPackage,
    getAllAccountPackage,
    getSBAccountIncome,
    getDSAccountIncome,
    getDSAccountIncomeReversal,
    getFDAccountIncome,
    getAllSBandDSIncome,
    getAllExpenditure,
    getFirstLoginBonusExpense,
    getTransactionBonusExpense,
    getReferralIncentiveExpense,
    getFirstLoginBonusExpenseReport,
    getTransactionBonusExpenseReport,
    getReferralIncentiveExpenseReport,
    deleteExpenditure,
    getProfit,
    getSBIncomeReport,
    getDSIncomeReport,
    getExpenditureReport,
    getTransaction,
    getOrder,
    getEcommerceIncome,
    getDailyEcommerceIncome,
    getEcommerceIncomeReport,
    getEcommerceDeposit,
    getEcommerceDepositReport,
    getEcommerceDSDeposit,
    getEcommerceDSDepositReport,
    getNonPayingDSCustomers,
    getNonPayingSBCustomers,
  };
