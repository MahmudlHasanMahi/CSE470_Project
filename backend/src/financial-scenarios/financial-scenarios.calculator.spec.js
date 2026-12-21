import { simulate } from './financial-scenarios.calculator';

const makeBaseline = (overrides = {}) => ({
  currentMonth: '2026-12',
  walletBalancePaisa: 2_000_000,
  incomePaisa: 1_000_000,
  nonDebtExpensePaisa: 800_000,
  debtPaymentPaisa: 0,
  expensesByCategoryPaisa: { food: 200_000 },
  ...overrides,
});

describe('financial scenario projections', () => {
  test('applies a -20% income change across all 12 months', () => {
    const result = simulate(
      makeBaseline(),
      [{ changeType: 'INCOME_CHANGE_PERCENT', percent: -20, startMonth: 1 }],
      12,
    );

    expect(result.scenario.months).toHaveLength(12);
    expect(result.scenario.months[0]).toMatchObject({
      month: '2027-01',
      income: 800_000,
    });
    expect(result.scenario.months[11].income).toBe(800_000);
  });

  test('starts a new monthly expense in its selected month', () => {
    const result = simulate(
      makeBaseline({
        walletBalancePaisa: 1_000_000,
        incomePaisa: 1_000_000,
        nonDebtExpensePaisa: 1_000_000,
      }),
      [
        {
          changeType: 'NEW_MONTHLY_EXPENSE',
          amount: 500_000,
          startMonth: 3,
        },
      ],
      12,
    );

    expect(result.scenario.months[1].expense).toBe(1_000_000);
    expect(result.scenario.months[2].expense).toBe(1_500_000);
    expect(result.scenario.firstNegativeMonth).toEqual({
      index: 5,
      month: '2027-05',
    });
  });

  test('applies a one-time purchase only in its selected month', () => {
    const result = simulate(
      makeBaseline({
        walletBalancePaisa: 2_000_000,
        incomePaisa: 1_000_000,
        nonDebtExpensePaisa: 1_000_000,
      }),
      [
        {
          changeType: 'ONE_TIME_PURCHASE',
          amount: 3_000_000,
          startMonth: 6,
        },
      ],
      12,
    );

    expect(result.scenario.months[4].expense).toBe(1_000_000);
    expect(result.scenario.months[5].expense).toBe(4_000_000);
    expect(result.scenario.firstNegativeMonth).toEqual({
      index: 6,
      month: '2027-06',
    });
    expect(result.scenario.months[6].expense).toBe(1_000_000);
  });

  test('cuts only the selected category and cannot reduce it below zero', () => {
    const result = simulate(
      makeBaseline({
        walletBalancePaisa: 0,
        incomePaisa: 1_000_000,
        nonDebtExpensePaisa: 1_000_000,
        expensesByCategoryPaisa: { food: 400_000 },
      }),
      [
        {
          changeType: 'CATEGORY_CUT_PERCENT',
          categoryId: 'food',
          percent: 25,
          startMonth: 1,
        },
        {
          changeType: 'CATEGORY_CUT_PERCENT',
          categoryId: 'food',
          percent: 100,
          startMonth: 2,
        },
      ],
      3,
    );

    expect(result.scenario.months[0].expense).toBe(900_000);
    expect(result.scenario.months[1].expense).toBe(600_000);
    expect(result.scenario.months[2].expense).toBe(600_000);
  });

  test('supports saved legacy fixed monthly change types', () => {
    const result = simulate(
      makeBaseline(),
      [
        { changeType: 'ADD_EXPENSE', amount: 10_000 },
        { changeType: 'REDUCE_EXPENSE', amount: 20_000 },
        { changeType: 'ADD_INCOME', amount: 30_000 },
      ],
      3,
    );

    expect(result.scenario.months[0]).toMatchObject({
      income: 1_030_000,
      expense: 790_000,
    });
  });
});
