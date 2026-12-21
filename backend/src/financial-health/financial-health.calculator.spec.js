import {
  analyzeMonth,
  classifyTxn,
  classifyAll,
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

  test('counts manual income with or without a personal wallet', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'income',
          isManual: true,
          createdBy: userId,
          category: { id: 'salary-category', name: 'Salary', color: '#123456' },
        },
        null,
        userId,
      ),
    ).toEqual({ kind: 'income', source: 'salary' });

    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'income',
          isManual: true,
          createdBy: userId,
          sourceWalletId: null,
          destinationWalletId: personalId,
          category: { id: 'other-income', name: 'Freelance', color: '#654321' },
        },
        personalId,
        userId,
      ),
    ).toEqual({ kind: 'income', source: 'income_entry' });
  });

  test('counts manual cash expenses without a wallet', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'expense',
          paymentMethod: 'CASH',
          isManual: true,
          createdBy: userId,
        },
        null,
        userId,
      ),
    ).toEqual({ kind: 'expense', source: 'spend' });
  });

  test('does not count walletless manual entries created by another user', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'expense',
          isManual: true,
          createdBy: 'another-user',
        },
        null,
        userId,
      ),
    ).toMatchObject({ kind: 'ignored' });
  });

  test('counts payouts as expenses leaving the personal wallet', () => {
    expect(
      classifyTxn(
        {
          status: 'posted',
          type: 'payout',
          sourceWalletId: personalId,
          destinationWalletId: null,
        },
        personalId,
        userId,
      ),
    ).toEqual({ kind: 'expense', source: 'spend' });
  });

  test('counts deposit and payin as income', () => {
    for (const type of ['deposit', 'payin']) {
      expect(
        classifyTxn(
          {
            status: 'posted',
            type,
            sourceWalletId: null,
            destinationWalletId: personalId,
          },
          personalId,
          userId,
        ),
      ).toEqual({ kind: 'income', source: type });
    }
  });

  test('counts an income entry alongside a department salary transfer', () => {
    const classified = classifyAll(
      [
        {
          status: 'posted',
          type: 'income',
          amount: '1000.00',
          occurredAt: new Date('2026-12-10T12:00:00+06:00'),
          isManual: true,
          createdBy: userId,
          category: { id: 'salary-category', name: 'Salary', color: '#123456' },
        },
        {
          status: 'posted',
          type: 'transfer',
          amount: '2000.00',
          occurredAt: new Date('2026-12-10T12:00:00+06:00'),
          sourceWalletId: 'department-wallet',
          destinationWalletId: personalId,
          sourceWallet: departmentWallet,
          destinationWallet: { userId, departmentId: null },
        },
      ],
      personalId,
      userId,
    );

    expect(totalsFor(classified, '2026-12').income).toBe(300000);
    expect(totalsFor(classified, '2026-12').incomeBySource).toEqual({
      salary: 300000,
    });
  });

  test('carries category names, ids and colors into breakdowns and trends', () => {
    const classified = classifyAll(
      [
        {
          status: 'posted',
          type: 'expense',
          amount: '12.50',
          occurredAt: new Date('2026-12-10T12:00:00+06:00'),
          sourceWalletId: personalId,
          destinationWalletId: null,
          categoryId: 'food-category',
          category: {
            id: 'food-category',
            name: 'Groceries',
            color: '#00aa88',
          },
        },
      ],
      personalId,
      userId,
    );
    const analysis = analyzeMonth({
      classified,
      month: '2026-12',
      now: new Date('2026-12-20T12:00:00+06:00'),
    });

    expect(analysis.categories).toContainEqual(
      expect.objectContaining({
        key: 'food-category',
        categoryId: 'food-category',
        name: 'Groceries',
        color: '#00aa88',
      }),
    );
    expect(analysis.trends.categoryTrend.categories).toContainEqual(
      expect.objectContaining({
        key: 'food-category',
        categoryId: 'food-category',
        name: 'Groceries',
        color: '#00aa88',
      }),
    );
  });

  test('maps missing category relations to Others', () => {
    const classified = classifyAll(
      [
        {
          status: 'posted',
          type: 'expense',
          amount: '12.50',
          occurredAt: new Date('2026-12-10T12:00:00+06:00'),
          sourceWalletId: personalId,
          destinationWalletId: null,
          categoryId: 'deleted-category',
          category: null,
        },
      ],
      personalId,
      userId,
    );
    const analysis = analyzeMonth({
      classified,
      month: '2026-12',
      now: new Date('2026-12-20T12:00:00+06:00'),
    });

    expect(analysis.categories).toContainEqual(
      expect.objectContaining({
        key: 'uncategorized',
        categoryId: null,
        name: 'Others',
        color: '#9e9e9e',
      }),
    );
  });

  test('groups outgoing IOU settlements under Others', () => {
    const analysis = analyzeMonth({
      classified: classifyAll(
        [
          {
            status: 'posted',
            type: 'settlement',
            amount: '30.00',
            occurredAt: new Date('2026-12-10T12:00:00+06:00'),
            sourceWalletId: personalId,
            destinationWalletId: 'recipient-wallet',
            category: null,
          },
        ],
        personalId,
        userId,
      ),
      month: '2026-12',
      now: new Date('2026-12-20T12:00:00+06:00'),
    });

    expect(analysis.categories).toContainEqual(
      expect.objectContaining({
        key: 'uncategorized',
        categoryId: null,
        name: 'Others',
        amount: 3000,
      }),
    );
  });

  test('keeps Others last after the top five categories and Other', () => {
    const categories = Array.from({ length: 6 }, (_, index) => ({
      id: `category-${index + 1}`,
      name: `Category ${index + 1}`,
      color: `#00000${index}`,
    }));
    const txns = [
      ...categories.map((category, index) => ({
        status: 'posted',
        type: 'expense',
        amount: String((categories.length - index) * 100),
        occurredAt: new Date('2026-12-10T12:00:00+06:00'),
        sourceWalletId: personalId,
        categoryId: category.id,
        category,
      })),
      {
        status: 'posted',
        type: 'expense',
        amount: '10000.00',
        occurredAt: new Date('2026-12-10T12:00:00+06:00'),
        sourceWalletId: personalId,
        category: null,
      },
    ];
    const analysis = analyzeMonth({
      classified: classifyAll(txns, personalId, userId),
      month: '2026-12',
      now: new Date('2026-12-20T12:00:00+06:00'),
    });

    expect(analysis.trends.categoryTrend.categories.map(({ key }) => key)).toEqual([
      'category-1',
      'category-2',
      'category-3',
      'category-4',
      'category-5',
      '__other',
      'uncategorized',
    ]);
    expect(analysis.trends.categoryTrend.categories.slice(-1)[0]).toMatchObject({
      name: 'Others',
      categoryId: null,
      color: '#9e9e9e',
    });
    expect(analysis.trends.categoryTrend.rows.at(-1).__other).toBe(10000);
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

  test('shows an uncategorized hint only when more than 20% is uncategorized', () => {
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
          name: 'Others',
          amount: 200,
          previousAmount: 100,
          change: 100,
          changePercent: 100,
          shareOfExpenses: 100,
        },
      ],
    });

    expect(insights).toContainEqual(
      expect.objectContaining({
        id: 'uncategorized',
        categoryId: null,
        color: '#9e9e9e',
      }),
    );
    expect(
      insights.find((insight) => insight.id === 'uncategorized'),
    ).not.toHaveProperty('flag');

    const belowThreshold = buildInsights({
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
          name: 'Others',
          amount: 40,
          previousAmount: 0,
          change: 40,
          changePercent: null,
          shareOfExpenses: 20,
        },
      ],
    });
    expect(belowThreshold).not.toContainEqual(
      expect.objectContaining({ id: 'uncategorized' }),
    );
  });
});
