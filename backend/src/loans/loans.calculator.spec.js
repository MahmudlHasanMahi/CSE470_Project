import { calculateLoanSchedule } from './loans.calculator';
import { toPaisa } from '../financial-health/financial-health.calculator';

describe('calculateLoanSchedule', () => {
  test('calculates the expected monthly payment for a standard amortizing loan', () => {
    const result = calculateLoanSchedule({
      principalPaisa: toPaisa('100000'),
      annualInterestRate: '12.000',
      termMonths: 12,
      startDate: new Date('2026-01-15T00:00:00.000Z'),
      dueDay: 15,
    });

    expect(result.regularPaymentPaisa).toBe(toPaisa('8884.88'));
    expect(result.schedule).toHaveLength(12);
    expect(result.schedule[0].dueDate).toEqual(
      new Date('2026-02-14T18:00:00.000Z'),
    );
  });

  test('creates an equal-principal schedule with zero interest', () => {
    const { schedule } = calculateLoanSchedule({
      principalPaisa: toPaisa('1000'),
      annualInterestRate: 0,
      termMonths: 3,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      dueDay: 31,
    });

    expect(schedule.reduce((sum, item) => sum + item.principalDuePaisa, 0)).toBe(
      toPaisa('1000'),
    );
    expect(schedule.map((item) => item.interestDuePaisa)).toEqual([0, 0, 0]);
    expect(schedule[0].dueDate).toEqual(new Date('2026-02-27T18:00:00.000Z'));
  });

  test('supports a one-month term and adjusts the final amount to clear principal', () => {
    const { schedule } = calculateLoanSchedule({
      principalPaisa: toPaisa('1000'),
      annualInterestRate: 12,
      termMonths: 1,
      startDate: new Date('2026-01-31T00:00:00.000Z'),
      dueDay: 31,
    });

    expect(schedule).toHaveLength(1);
    expect(schedule[0].principalDuePaisa).toBe(toPaisa('1000'));
    expect(
      schedule[0].amountDuePaisa,
    ).toBe(schedule[0].principalDuePaisa + schedule[0].interestDuePaisa);
  });

  test('ends with zero principal and sums scheduled principal exactly', () => {
    const principalPaisa = toPaisa('100000');
    const { schedule } = calculateLoanSchedule({
      principalPaisa,
      annualInterestRate: 7.125,
      termMonths: 37,
      startDate: new Date('2026-12-19T00:00:00.000Z'),
      dueDay: 30,
    });

    expect(
      schedule.reduce((sum, item) => sum + item.principalDuePaisa, 0),
    ).toBe(principalPaisa);
    expect(
      schedule.at(-1).principalDuePaisa,
    ).toBeGreaterThan(0);
  });

  test('keeps long schedules finite at the maximum stored interest rate', () => {
    const principalPaisa = toPaisa('100000');
    const { regularPaymentPaisa, schedule } = calculateLoanSchedule({
      principalPaisa,
      annualInterestRate: 999.999,
      termMonths: 480,
      startDate: new Date('2026-12-19T00:00:00.000Z'),
      dueDay: 30,
    });

    expect(Number.isFinite(regularPaymentPaisa)).toBe(true);
    expect(schedule).toHaveLength(480);
    expect(
      schedule.reduce((sum, item) => sum + item.principalDuePaisa, 0),
    ).toBe(principalPaisa);
  });
});
