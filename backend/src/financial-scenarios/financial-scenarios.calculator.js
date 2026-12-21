import {
  addMonths,
  formatMoney,
  fromPaisa,
} from '../financial-health/financial-health.calculator';

export const CHANGE_TYPES = [
  'INCOME_CHANGE_PERCENT',
  'NEW_MONTHLY_EXPENSE',
  'ONE_TIME_PURCHASE',
  'CATEGORY_CUT_PERCENT',
  'ADD_EXPENSE',
  'REDUCE_EXPENSE',
  'ADD_INCOME',
];

const roundPaisa = (amount) => Math.round(amount);

function projectPath(baseline, items, horizonMonths) {
  const months = [];
  let balance = baseline.walletBalancePaisa;
  let surplusTotal = 0;
  let incomeTotal = 0;
  let expenseTotal = 0;
  let firstNegativeMonth = null;
  const baseExpense = baseline.nonDebtExpensePaisa + baseline.debtPaymentPaisa;

  for (let index = 1; index <= horizonMonths; index += 1) {
    let incomePercent = 0;
    let fixedIncome = 0;
    let addedExpense = 0;
    let reducedExpense = 0;
    let oneTimeExpense = 0;
    const categoryCuts = new Map();

    for (const item of items) {
      const startMonth = item.startMonth ?? 1;
      if (startMonth > index) continue;

      switch (item.changeType) {
        case 'INCOME_CHANGE_PERCENT':
          incomePercent += item.percent;
          break;
        case 'NEW_MONTHLY_EXPENSE':
        case 'ADD_EXPENSE':
          addedExpense += item.amount;
          break;
        case 'ONE_TIME_PURCHASE':
          if (startMonth === index) oneTimeExpense += item.amount;
          break;
        case 'CATEGORY_CUT_PERCENT':
          categoryCuts.set(
            item.categoryId,
            (categoryCuts.get(item.categoryId) || 0) + item.percent,
          );
          break;
        case 'REDUCE_EXPENSE':
          reducedExpense += item.amount;
          break;
        case 'ADD_INCOME':
          fixedIncome += item.amount;
          break;
        default:
          break;
      }
    }

    let categoryReduction = 0;
    for (const [categoryId, percent] of categoryCuts) {
      const categoryExpense = baseline.expensesByCategoryPaisa[categoryId] || 0;
      categoryReduction += Math.round(
        (categoryExpense * Math.min(percent, 100)) / 100,
      );
    }

    const income =
      roundPaisa(baseline.incomePaisa * (1 + incomePercent / 100)) +
      fixedIncome;
    const expense = Math.max(
      baseExpense +
        addedExpense +
        oneTimeExpense -
        reducedExpense -
        categoryReduction,
      0,
    );
    const surplus = income - expense;
    balance += surplus;
    surplusTotal += surplus;
    incomeTotal += income;
    expenseTotal += expense;

    const month = addMonths(baseline.currentMonth, index);
    if (balance < 0 && firstNegativeMonth === null) {
      firstNegativeMonth = { index, month };
    }
    months.push({ index, month, income, expense, surplus, balance });
  }

  return {
    months,
    averageMonthlyIncomePaisa: roundPaisa(incomeTotal / horizonMonths),
    averageMonthlyExpensePaisa: roundPaisa(expenseTotal / horizonMonths),
    averageMonthlySurplusPaisa: roundPaisa(surplusTotal / horizonMonths),
    endingBalancePaisa: balance,
    firstNegativeMonth,
  };
}

/** Project the fixed baseline and scenario independently, using paisa throughout. */
export function simulate(baseline, items, horizonMonths) {
  const original = projectPath(baseline, [], horizonMonths);
  const scenario = projectPath(baseline, items, horizonMonths);
  const endingBalanceChange =
    scenario.endingBalancePaisa - original.endingBalancePaisa;
  const averageSurplusChange =
    scenario.averageMonthlySurplusPaisa - original.averageMonthlySurplusPaisa;
  const feedback = [];

  if (averageSurplusChange > 0) {
    feedback.push(
      `Your changes improve average monthly surplus by ${formatMoney(averageSurplusChange)}.`,
    );
  } else if (averageSurplusChange < 0) {
    feedback.push(
      `Your changes reduce average monthly surplus by ${formatMoney(Math.abs(averageSurplusChange))}.`,
    );
  } else {
    feedback.push('Your changes do not affect average monthly surplus.');
  }

  if (scenario.firstNegativeMonth) {
    feedback.push(
      `The scenario balance first falls below zero in month ${scenario.firstNegativeMonth.index} (${scenario.firstNegativeMonth.month}).`,
    );
  } else {
    feedback.push(
      'The scenario balance stays at or above zero throughout the projection.',
    );
  }

  if (endingBalanceChange !== 0) {
    feedback.push(
      `The scenario ending balance is ${formatMoney(Math.abs(endingBalanceChange))} ${
        endingBalanceChange > 0 ? 'higher' : 'lower'
      } than the baseline.`,
    );
  }

  return { baseline: original, scenario, feedback };
}

function serializePath(path) {
  return {
    months: path.months.map((month) => ({
      index: month.index,
      month: month.month,
      income: fromPaisa(month.income),
      expense: fromPaisa(month.expense),
      surplus: fromPaisa(month.surplus),
      balance: fromPaisa(month.balance),
    })),
    averageMonthlyIncome: fromPaisa(path.averageMonthlyIncomePaisa),
    averageMonthlyExpense: fromPaisa(path.averageMonthlyExpensePaisa),
    averageMonthlySurplus: fromPaisa(path.averageMonthlySurplusPaisa),
    endingBalance: fromPaisa(path.endingBalancePaisa),
    firstNegativeMonth: path.firstNegativeMonth,
  };
}

export function serializeSimulation(result, baseline, horizonMonths, health) {
  return {
    horizonMonths,
    baseline: {
      month: baseline.currentMonth,
      walletBalance: fromPaisa(baseline.walletBalancePaisa),
      monthsConsidered: baseline.monthsConsidered,
      confidence: baseline.confidence,
      projection: serializePath(result.baseline),
    },
    scenario: {
      projection: serializePath(result.scenario),
    },
    health: {
      before: health.before,
      after: health.after,
      note: 'Budget adherence and debt load are held at today’s values; savings rate and emergency fund use the average projected month.',
    },
    feedback: result.feedback,
  };
}
