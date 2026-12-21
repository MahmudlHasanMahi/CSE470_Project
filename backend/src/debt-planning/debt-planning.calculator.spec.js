import { calculateLoanSchedule } from '../loans/loans.calculator';
import { toPaisa } from '../financial-health/financial-health.calculator';
import { simulateRepayment } from './debt-planning.calculator';

const makeLoan = (overrides = {}) => ({
  id: 'loan-a',
  lender: 'Lender A',
  remainingPrincipalPaisa: 100_000,
  annualInterestRate: 0,
  monthlyPaymentPaisa: 10_000,
  ...overrides,
});

describe('debt repayment simulation', () => {
  test('matches the scheduled payoff month and interest when paying minimums only', () => {
    const schedule = calculateLoanSchedule({
      principalPaisa: toPaisa('100000'),
      annualInterestRate: 12,
      termMonths: 12,
      startDate: new Date('2026-01-15T00:00:00Z'),
      dueDay: 15,
    });
    const result = simulateRepayment({
      loans: [
        makeLoan({
          remainingPrincipalPaisa: toPaisa('100000'),
          annualInterestRate: 12,
          monthlyPaymentPaisa: schedule.regularPaymentPaisa,
        }),
      ],
      extraPaisa: 0,
      strategy: 'avalanche',
      startMonth: '2026-12',
    });
    const scheduledInterest = schedule.schedule.reduce(
      (sum, installment) => sum + installment.interestDuePaisa,
      0,
    );

    expect(result.monthsToDebtFree).toBe(schedule.schedule.length);
    expect(result.totalInterestPaisa).toBe(scheduledInterest);
  });

  test('uses the selected target strategy and spills extra to the next loan', () => {
    const loans = [
      makeLoan({
        id: 'small',
        lender: 'Small balance',
        remainingPrincipalPaisa: 1_500,
        annualInterestRate: 0,
        monthlyPaymentPaisa: 1_000,
      }),
      makeLoan({
        id: 'high-rate',
        lender: 'High rate',
        remainingPrincipalPaisa: 10_000,
        annualInterestRate: 24,
        monthlyPaymentPaisa: 1_000,
      }),
    ];

    const avalanche = simulateRepayment({
      loans,
      extraPaisa: 3_000,
      strategy: 'avalanche',
      startMonth: '2026-12',
    });
    const snowball = simulateRepayment({
      loans,
      extraPaisa: 3_000,
      strategy: 'snowball',
      startMonth: '2026-12',
    });

    expect(avalanche.payoffOrder[0]).toMatchObject({
      loanId: 'small',
      monthCleared: 2,
    });
    expect(snowball.payoffOrder[0]).toMatchObject({
      loanId: 'small',
      monthCleared: 1,
    });
    expect(avalanche.timeline[0].remainingPaisa).toBeLessThan(10_000);
    expect(avalanche.totalInterestPaisa).toBeLessThan(
      snowball.totalInterestPaisa,
    );
  });

  test('rolls a paid-off loan minimum into the next month', () => {
    const result = simulateRepayment({
      loans: [
        makeLoan({
          id: 'first',
          remainingPrincipalPaisa: 1_000,
          monthlyPaymentPaisa: 1_000,
        }),
        makeLoan({
          id: 'second',
          remainingPrincipalPaisa: 10_000,
          monthlyPaymentPaisa: 1_000,
        }),
      ],
      extraPaisa: 0,
      strategy: 'snowball',
      startMonth: '2026-12',
    });

    expect(result.timeline[0].remainingPaisa).toBe(9_000);
    expect(result.timeline[1].remainingPaisa).toBe(7_000);
  });

  test('caps a long projection at 600 months and downsamples the timeline', () => {
    const result = simulateRepayment({
      loans: [
        makeLoan({
          remainingPrincipalPaisa: 1_000_000,
          annualInterestRate: 0,
          monthlyPaymentPaisa: 1,
        }),
      ],
      extraPaisa: 0,
      strategy: 'snowball',
      startMonth: '2026-12',
    });

    expect(result.monthsToDebtFree).toBeNull();
    expect(result.timeline).toHaveLength(60);
    expect(result.timeline[result.timeline.length - 1].month).toBe('2076-12');
  });

  test('returns a zero-month payoff for no remaining balances', () => {
    const result = simulateRepayment({
      loans: [makeLoan({ remainingPrincipalPaisa: 0 })],
      extraPaisa: 0,
      strategy: 'avalanche',
      startMonth: '2026-12',
    });

    expect(result).toMatchObject({
      monthsToDebtFree: 0,
      totalInterestPaisa: 0,
      payoffOrder: [],
      timeline: [],
    });
  });
});
