import { calculateHealthScore, ratingForScore } from './financial-health.score';

describe('calculateHealthScore', () => {
  test('awards full marks when all four components meet their targets', () => {
    const result = calculateHealthScore({
      incomePaisa: 1_000_000,
      expensePaisa: 700_000,
      debtPaymentPaisa: 50_000,
      budgetItems: [
        { limitPaisa: 100_000, spentPaisa: 90_000 },
        { limitPaisa: 200_000, spentPaisa: 200_000 },
      ],
      activeLoanCount: 1,
      personalWalletBalancePaisa: 3_000_000,
      previousMonthlyExpenses: [500_000, 500_000, 500_000],
      currentMonthExpensePaisa: 700_000,
    });

    expect(result).toEqual({
      score: 100,
      rating: 'Excellent',
      components: expect.arrayContaining([
        expect.objectContaining({
          key: 'savingsRate',
          points: 25,
          max: 25,
          skipped: false,
        }),
        expect.objectContaining({
          key: 'budgetAdherence',
          points: 25,
          max: 25,
          skipped: false,
        }),
        expect.objectContaining({
          key: 'debtLoad',
          points: 25,
          max: 25,
          skipped: false,
        }),
        expect.objectContaining({
          key: 'emergencyFund',
          points: 25,
          max: 25,
          skipped: false,
        }),
      ]),
    });
  });

  test('rescales the score when components are skipped', () => {
    const result = calculateHealthScore({
      incomePaisa: 100_000,
      expensePaisa: 90_000,
      debtPaymentPaisa: 0,
      budgetItems: null,
      activeLoanCount: 0,
      personalWalletBalancePaisa: 30_000,
      previousMonthlyExpenses: [10_000],
      currentMonthExpensePaisa: 90_000,
    });

    expect(result.score).toBe(50);
    expect(result.rating).toBe('Fair');
    expect(
      result.components.filter((component) => component.skipped),
    ).toHaveLength(2);
  });

  test('scores debt payments with zero income as zero rather than skipping debt load', () => {
    const result = calculateHealthScore({
      incomePaisa: 0,
      expensePaisa: 10_000,
      debtPaymentPaisa: 5_000,
      budgetItems: null,
      activeLoanCount: 1,
      personalWalletBalancePaisa: 0,
      previousMonthlyExpenses: [],
      currentMonthExpensePaisa: 10_000,
    });

    expect(
      result.components.find((component) => component.key === 'debtLoad'),
    ).toMatchObject({
      points: 0,
      value: null,
      skipped: false,
    });
  });

  test('caps emergency-fund points at the six-month target', () => {
    const result = calculateHealthScore({
      incomePaisa: 1_000_000,
      expensePaisa: 500_000,
      debtPaymentPaisa: 0,
      budgetItems: [],
      personalWalletBalancePaisa: 600_000,
      previousMonthlyExpenses: [100_000, 100_000, 100_000],
      currentMonthExpensePaisa: 500_000,
    });

    expect(
      result.components.find((component) => component.key === 'emergencyFund'),
    ).toMatchObject({
      points: 25,
      value: 6,
      skipped: false,
    });
  });

  test.each([
    [80, 'Excellent'],
    [60, 'Good'],
    [40, 'Fair'],
    [39, 'Needs attention'],
  ])('rates score %i as %s', (score, expected) => {
    expect(ratingForScore(score)).toBe(expected);
  });
});
