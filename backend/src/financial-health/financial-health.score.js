import { round1 } from './financial-health.calculator';

const COMPONENT_MAX = 25;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export function ratingForScore(score) {
  if (score >= 80) return 'Excellent';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Fair';
  return 'Needs attention';
}

export function calculateHealthScore({
  incomePaisa,
  expensePaisa,
  debtPaymentPaisa,
  debtLoadIncomePaisa = incomePaisa,
  budgetItems,
  activeLoanCount = 0,
  personalWalletBalancePaisa,
  previousMonthlyExpenses = [],
  currentMonthExpensePaisa,
}) {
  const components = [];
  const add = (key, label, points, value, skipped = false, reason = null) => {
    components.push({
      key,
      label,
      points: round1(points),
      max: COMPONENT_MAX,
      value,
      skipped,
      reason,
    });
  };

  // A month without income earns no savings-rate credit; negative savings never scores.
  const savingsRate =
    incomePaisa > 0
      ? ((incomePaisa - expensePaisa) / incomePaisa) * 100
      : expensePaisa > 0
        ? -100
        : 0;
  add(
    'savingsRate',
    'Savings rate',
    clamp(savingsRate / 20, 0, 1) * COMPONENT_MAX,
    round1(savingsRate),
  );

  if (budgetItems === null || budgetItems === undefined) {
    add(
      'budgetAdherence',
      'Budget adherence',
      0,
      null,
      true,
      'No budget exists for this month.',
    );
  } else if (budgetItems.length === 0) {
    add(
      'budgetAdherence',
      'Budget adherence',
      0,
      null,
      true,
      'No budget items exist for this month.',
    );
  } else {
    // Each budget category contributes equally to the adherence share.
    const adhered = budgetItems.filter(
      (item) => item.spentPaisa <= item.limitPaisa,
    ).length;
    const adherenceRate = (adhered / budgetItems.length) * 100;
    add(
      'budgetAdherence',
      'Budget adherence',
      (adhered / budgetItems.length) * COMPONENT_MAX,
      round1(adherenceRate),
    );
  }

  // Keep the component when either an active loan or debt-payment activity exists.
  if (activeLoanCount <= 0 && debtPaymentPaisa <= 0) {
    add(
      'debtLoad',
      'Debt load',
      0,
      null,
      true,
      'No active loans or debt payments.',
    );
  } else if (debtLoadIncomePaisa <= 0) {
    add('debtLoad', 'Debt load', 0, null);
  } else {
    // Debt payments earn full points at 10% of income and none at 40%.
    const debtRate = (debtPaymentPaisa / debtLoadIncomePaisa) * 100;
    const points = clamp(
      ((40 - debtRate) / 30) * COMPONENT_MAX,
      0,
      COMPONENT_MAX,
    );
    add('debtLoad', 'Debt load', points, round1(debtRate));
  }

  // Ignore months without expense activity; use this month's expenses if history is empty.
  const expenseHistory = previousMonthlyExpenses
    .filter((expense) => expense > 0)
    .slice(-3);
  const averageMonthlyExpenses = expenseHistory.length
    ? Math.round(
        expenseHistory.reduce((total, expense) => total + expense, 0) /
          expenseHistory.length,
      )
    : currentMonthExpensePaisa;
  if (averageMonthlyExpenses <= 0) {
    add(
      'emergencyFund',
      'Emergency fund',
      0,
      null,
      true,
      'No expense data is available.',
    );
  } else {
    // Six average months of expenses is the emergency-fund target.
    const fundMonths = personalWalletBalancePaisa / averageMonthlyExpenses;
    add(
      'emergencyFund',
      'Emergency fund',
      clamp(fundMonths / 6, 0, 1) * COMPONENT_MAX,
      round1(fundMonths),
    );
  }

  const applicable = components.filter((component) => !component.skipped);
  const possibleMax = applicable.reduce(
    (total, component) => total + component.max,
    0,
  );
  const earned = applicable.reduce(
    (total, component) => total + component.points,
    0,
  );
  const score = possibleMax > 0 ? Math.round((earned / possibleMax) * 100) : 0;

  return {
    score,
    rating: ratingForScore(score),
    components,
  };
}
