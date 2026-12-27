const accountTransactionService = require('../Service/index');
require('dotenv').config()
const bcrypt = require('bcrypt')
 
      const getAllDSAccount = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const DSAccount = await accountTransactionService.getAllDSAccount(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getSBWalletBalance = async (req, res) => {
        const { date, branchId, page = null } = req.body || {};
        if ((branchId != null && typeof branchId !== 'string') ||
            (page !== null && (!Number.isSafeInteger(page) || page < 1 || page > 1000000))) {
          return res.status(400).json({ message: 'Invalid branch or page.' });
        }
        try {
          const result = await accountTransactionService.getSBWalletBalance(date, branchId, page);
          res.json(result);
        } catch (error) {
          res.status(500).json({ message: 'Unable to load SB wallet balances.' });
        }
      };

      const getAllAvailableBalance = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const availableBalance = await accountTransactionService.getAllAvailableBalance(date,branchId);
            res.status(200).json(availableBalance);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDSAccountWithdrawal = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const DSAccount = await accountTransactionService.getAllDSAccountWithdrawal(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getDSAccountWithdrawalReport = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const report = await accountTransactionService.getDSAccountWithdrawalReport(date,branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFreeToWithdrawWithdrawal = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const withdrawal = await accountTransactionService.getAllFreeToWithdrawWithdrawal(date,branchId);
            res.status(200).json(withdrawal);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getFreeToWithdrawWithdrawalReport = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const report = await accountTransactionService.getFreeToWithdrawWithdrawalReport(date,branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDSAccountCharge = async (req, res) => {
        try {
            const DSAccount = await accountTransactionService.getAllDSAccountCharge();
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
 
      const getAllSBAccount = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const SBAccount = await accountTransactionService.getAllSBAccount(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFDAccount = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const FDAccount = await accountTransactionService.getAllFDAccount(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFDInterestIncome = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const FDAccount = await accountTransactionService.getAllFDInterestIncome(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFDInterestExpense = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const FDAccount = await accountTransactionService.getAllFDInterestExpense(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFDTransaction = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const FDAccount = await accountTransactionService.getAllFDTransaction(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllFDPackage = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const FDAccount = await accountTransactionService.getAllFDPackage(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllSBAccountWithdrawal = async (req, res) => {
        try {
            const SBAccount = await accountTransactionService.getAllSBAccountWithdrawal();
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllContribution = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const totalContribution = await accountTransactionService.getAllSBandDSAccount(date,branchId);
            res.status(200).json(totalContribution);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailyDSAccount = async (req, res) => {
        try {
            const {date,branchId} = req.body

            const DSAccount = await accountTransactionService.getAllDailyDSAccount(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailyFDAccount = async (req, res) => {
        try {
            const {date,branchId} = req.body

            const DSAccount = await accountTransactionService.getAllDailyFDAccount(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailyDSAccountWithdrawal = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const DSAccount = await accountTransactionService.getAllDailyDSAccountWithdrawal(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailyDSAccountCharge = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const DSAccount = await accountTransactionService.getAllDailyDSAccountCharge(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
 
      const getAllDailySBAccount = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const SBAccount = await accountTransactionService.getAllDailySBAccount(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailySBAccountWithdrawal = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const SBAccount = await accountTransactionService.getAllDailySBAccountWithdrawal(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getSBAccountIncome = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const SBAccount = await accountTransactionService.getSBAccountIncome(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getDSAccountIncome = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const SBAccount = await accountTransactionService.getDSAccountIncome(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getFDAccountIncome = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const FDAccount = await accountTransactionService.getFDAccountIncome(date,branchId);
            res.status(200).json(FDAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllSBandDSIncome = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const totalContribution = await accountTransactionService.getAllSBandDSIncome(date,branchId);
            res.status(200).json(totalContribution);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDailyContribution = async (req, res) => {
        try {
            const {date,branchId} = req.body
            const totalContribution = await accountTransactionService.getAllDailySBandDSAccount(date,branchId);
            res.status(200).json(totalContribution);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllDSAccountPackage = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const DSAccount = await accountTransactionService.getAllDSAccountPackage(date,branchId);
            res.status(200).json(DSAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllSBAccountPackage = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const SBAccount = await accountTransactionService.getAllSBAccountPackage(date,branchId);
            res.status(200).json(SBAccount);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllAccountPackage = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const packages = await accountTransactionService.getAllAccountPackage(date,branchId);
            res.status(200).json(packages);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getAllExpenditure = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const expenditure = await accountTransactionService.getAllExpenditure(date,branchId);
            res.status(200).json(expenditure);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getFirstLoginBonusExpense = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const expenditure = await accountTransactionService.getFirstLoginBonusExpense(date,branchId);
            res.status(200).json(expenditure);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getTransactionBonusExpense = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const expenditure = await accountTransactionService.getTransactionBonusExpense(date,branchId);
            res.status(200).json(expenditure);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getReferralIncentiveExpense = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const expenditure = await accountTransactionService.getReferralIncentiveExpense(date,branchId);
            res.status(200).json(expenditure);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getFirstLoginBonusExpenseReport = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const report = await accountTransactionService.getFirstLoginBonusExpenseReport(date,branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getTransactionBonusExpenseReport = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const report = await accountTransactionService.getTransactionBonusExpenseReport(date,branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getReferralIncentiveExpenseReport = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const report = await accountTransactionService.getReferralIncentiveExpenseReport(date,branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const deleteExpenditure = async (req, res) => {
        // const {date,branchId} = req.body
        const expenditureId = req.params.id
        try {
            const expenditure = await accountTransactionService.deleteExpenditure(expenditureId);
            res.status(200).json(expenditure);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getProfit = async (req, res) => {
        const {date,branchId} = req.body
        try {
            const profit = await accountTransactionService.getProfit(date,branchId);
            res.status(200).json(profit);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getSBIncomeReport = async (req, res) => {
        try {
            const SBIncomeReport = await accountTransactionService.getSBIncomeReport();
            res.status(200).json(SBIncomeReport);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getDSIncomeReport = async (req, res) => {
        try {
            const DSIncomeReport = await accountTransactionService.getDSIncomeReport();
            res.status(200).json(DSIncomeReport);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getExpenditureReport = async (req, res) => {
        try {
            const ExpenditureReport = await accountTransactionService.getExpenditureReport();
            res.status(200).json(ExpenditureReport);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getTransaction = async (req, res) => {
    const createdBy = req.staff.staffId;

        try {
            const transaction = await accountTransactionService.getTransaction(createdBy);
            res.status(200).json(transaction);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }
      const getOrder = async (req, res) => {
        try {
            const { page, limit, search } = req.body || {};
            const order = await accountTransactionService.getOrder({ page, limit, search });
            res.status(200).json(order);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceIncome = async (req, res) => {
        const {date, branchId} = req.body;
        try {
            const ecommerceIncome = await accountTransactionService.getEcommerceIncome(date, branchId);
            res.status(200).json(ecommerceIncome);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getDailyEcommerceIncome = async (req, res) => {
        const {date, branchId} = req.body;
        try {
            const ecommerceIncome = await accountTransactionService.getDailyEcommerceIncome(date, branchId);
            res.status(200).json(ecommerceIncome);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceIncomeReport = async (req, res) => {
        const {date, branchId} = req.body;
        try {
            const report = await accountTransactionService.getEcommerceIncomeReport(date, branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceDeposit = async (req, res) => {
        const { date, branchId } = req.body;
        try {
            const ecommerceDeposit = await accountTransactionService.getEcommerceDeposit(date, branchId);
            res.status(200).json(ecommerceDeposit);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceDepositReport = async (req, res) => {
        const { date, branchId } = req.body;
        try {
            const report = await accountTransactionService.getEcommerceDepositReport(date, branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceDSDeposit = async (req, res) => {
        const { date, branchId } = req.body;
        try {
            const ecommerceDSDeposit = await accountTransactionService.getEcommerceDSDeposit(date, branchId);
            res.status(200).json(ecommerceDSDeposit);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getEcommerceDSDepositReport = async (req, res) => {
        const { date, branchId } = req.body;
        try {
            const report = await accountTransactionService.getEcommerceDSDepositReport(date, branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getNonPayingDSCustomers = async (req, res) => {
        const { period, branchId } = req.body;
        try {
            const report = await accountTransactionService.getNonPayingDSCustomers(period, branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

      const getNonPayingSBCustomers = async (req, res) => {
        const { period, branchId } = req.body;
        try {
            const report = await accountTransactionService.getNonPayingSBCustomers(period, branchId);
            res.status(200).json(report);
        } catch (error) {
            res.status(500).json({ message: error.message });
        }
      }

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
    getAllContribution,
    getAllDailyDSAccount,
    getAllDailyFDAccount,
    getAllDailyDSAccountWithdrawal,
    getAllDailyDSAccountCharge,
    getAllDailySBAccount,
    getAllDailySBAccountWithdrawal,
    getAllDailyContribution,
    getAllDSAccountPackage,
    getAllSBAccountPackage,
    getAllAccountPackage,
    getSBAccountIncome,
    getDSAccountIncome,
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
