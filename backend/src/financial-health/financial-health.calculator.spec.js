import {
  classifyTxn,
  buildInsights,
  isCompleted,
  totalsFor,
} from './financial-health.calculator';

const personalId = 'personal';
const userId = 'employee';
const personWallet = { userId: 'other-user', departmentId: null };
const departmentWallet = { userId: null, departmentId: 'department' };

describe('financial-health transaction rules', () => {
  test('counts posted transactions and continues to accept completed status', () => {
    expect(isCompleted('posted')).toBe(true);
    expect(isCompleted('completed')).toBe(true);
  });

  test('counts department transfers as income but ignores transfers from people', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'transfer',
          sourceWalletId: 'department-wallet',
          destinationWalletId: personalId,
          sourceWallet: departmentWallet,
          destinationWallet: { userId, departmentId: null },
        },
        personalId,
        userId,
      ),
    ).toEqual({ kind: 'income', source: 'salary' });

    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'transfer',
          sourceWalletId: 'other-wallet',
          destinationWalletId: personalId,
          sourceWallet: personWallet,
          destinationWallet: { userId, departmentId: null },
        },
        personalId,
        userId,
      ),
    ).toMatchObject({ kind: 'ignored' });
  });

  test('treats own-wallet transfers as neither income nor expense', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'transfer',
          sourceWalletId: 'other-own-wallet',
          destinationWalletId: personalId,
          sourceWallet: { userId, departmentId: null },
          destinationWallet: { userId, departmentId: null },
        },
        personalId,
        userId,
      ),
    ).toMatchObject({ kind: 'ignored' });
  });

  test('classifies debt repayments and settlements by direction', () => {
    const outgoing = {
      status: 'posted',
      sourceWalletId: personalId,
      destinationWalletId: 'other-wallet',
    };
    expect(
      classifyTxn({ ...outgoing, type: 'loan_repayment' }, personalId, userId),
    ).toEqual({ kind: 'expense', source: 'debt_payment' });
    expect(
      classifyTxn({ ...outgoing, type: 'settlement' }, personalId, userId),
    ).toEqual({ kind: 'expense', source: 'spend' });
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'settlement',
          sourceWalletId: 'other-wallet',
          destinationWalletId: personalId,
        },
        personalId,
        userId,
      ),
    ).toMatchObject({ kind: 'ignored' });
  });

  test('exposes debt payments in monthly totals', () => {
    expect(
      totalsFor(
        [
          {
            month: '2026-12',
            day: 1,
            kind: 'expense',
            source: 'debt_payment',
            amount: 1250,
          },
          {
            month: '2026-12',
            day: 1,
            kind: 'expense',
            source: 'spend',
            amount: 2500,
          },
        ],
        '2026-12',
      ).debtPayment,
    ).toBe(1250);
  });

  test('uses the requested comparison wording and flags increases above ten percent', () => {
    const insights = buildInsights({
      isCurrentMonth: false,
      summary: {
        transactionCount: 1,
        income: 2000,
        expense: 1050,
        debtPayment: 111,
        savings: 950,
        savingsRate: 47.5,
      },
      previous: {
        basis: 'full_month',
        expense: 1000,
        expenseChangePercent: 5,
        debtPayment: 100,
        debtPaymentChangePercent: 11,
        savingsRate: 12,
      },
      history: { hasEnoughHistory: false },
      projection: null,
      categories: [],
    });

    expect(insights).toEqual(
      expect.arrayContaining([
        {
          id: 'expense_up',
          severity: 'warning',
          message: 'Expenses increased 5% compared to last month.',
        },
        {
          id: 'debt_payment_up',
          severity: 'warning',
          message: 'Debt payments increased 11% compared to last month.',
          flag: true,
        },
        {
          id: 'savings_rate',
          severity: 'positive',
          message: 'Savings rate improved from 12% to 48%.',
        },
      ]),
    );
  });

  test('flags a significant increase when the category is uncategorized', () => {
    const insights = buildInsights({
      isCurrentMonth: false,
      summary: {
        transactionCount: 1,
        income: 1000,
        expense: 200,
        debtPayment: 0,
        savings: 800,
        savingsRate: 80,
      },
      previous: {
        basis: 'full_month',
        expense: 100,
        expenseChangePercent: 100,
        debtPayment: 0,
        debtPaymentChangePercent: null,
        savingsRate: 80,
      },
      history: { hasEnoughHistory: false },
      projection: null,
      categories: [
        {
          key: 'uncategorized',
          name: 'Uncategorized',
          amount: 200,
          previousAmount: 100,
          change: 100,
          changePercent: 100,
          shareOfExpenses: 100,
        },
      ],
    });

    expect(insights).toContainEqual(
      expect.objectContaining({ id: 'uncategorized', flag: true }),
    );
  });
});
