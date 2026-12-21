import { addMonths } from '../financial-health/financial-health.calculator';

export const MAX_SIMULATION_MONTHS = 600;
export const MAX_TIMELINE_POINTS = 60;

const compareById = (left, right) =>
  String(left.id).localeCompare(String(right.id));

function compareTargets(left, right, strategy) {
  if (strategy === 'avalanche') {
    const rateDifference =
      right.annualInterestRate - left.annualInterestRate;
    if (rateDifference !== 0) return rateDifference;
  } else {
    const balanceDifference = left.balancePaisa - right.balancePaisa;
    if (balanceDifference !== 0) return balanceDifference;
  }
  return compareById(left, right);
}

function downsampleTimeline(timeline, maxPoints) {
  if (timeline.length <= maxPoints) return timeline;
  const indexes = new Set();
  for (let point = 0; point < maxPoints; point += 1) {
    indexes.add(
      Math.round((point * (timeline.length - 1)) / (maxPoints - 1)),
    );
  }
  return [...indexes]
    .sort((left, right) => left - right)
    .map((index) => timeline[index]);
}

export function simulateRepayment({
  loans,
  extraPaisa,
  strategy,
  startMonth,
}) {
  if (!['avalanche', 'snowball'].includes(strategy)) {
    throw new Error('strategy must be avalanche or snowball');
  }

  const states = loans
    .map((loan) => ({
      id: loan.id,
      lender: loan.lender,
      balancePaisa: Math.max(0, Math.round(loan.remainingPrincipalPaisa)),
      annualInterestRate: Number(loan.annualInterestRate),
      monthlyPaymentPaisa: Math.max(
        0,
        Math.round(loan.monthlyPaymentPaisa),
      ),
      paidOffMonth:
        loan.remainingPrincipalPaisa <= 0 ? 0 : null,
    }))
    .sort(compareById);

  const payoffOrder = [];
  const timeline = [];
  if (states.every((loan) => loan.balancePaisa === 0)) {
    return {
      monthsToDebtFree: 0,
      totalInterestPaisa: 0,
      payoffOrder,
      timeline,
    };
  }

  let totalInterestPaisa = 0;
  let monthsToDebtFree = null;
  const recurringExtra = Math.max(0, Math.round(extraPaisa));

  for (
    let monthNumber = 1;
    monthNumber <= MAX_SIMULATION_MONTHS;
    monthNumber += 1
  ) {
    // A paid-off loan frees its minimum payment starting the following month.
    let freedMinimumsPaisa = 0;
    for (const loan of states) {
      if (loan.balancePaisa === 0) {
        if (loan.paidOffMonth !== null && loan.paidOffMonth < monthNumber) {
          freedMinimumsPaisa += loan.monthlyPaymentPaisa;
        }
        continue;
      }

      const interestPaisa = Math.round(
        (loan.balancePaisa * loan.annualInterestRate) / 1200,
      );
      totalInterestPaisa += interestPaisa;
      loan.balancePaisa += interestPaisa;

      const minimumPaidPaisa = Math.min(
        loan.monthlyPaymentPaisa,
        loan.balancePaisa,
      );
      loan.balancePaisa -= minimumPaidPaisa;
      if (loan.balancePaisa === 0) {
        loan.paidOffMonth = monthNumber;
        payoffOrder.push({
          loanId: loan.id,
          lender: loan.lender,
          monthCleared: monthNumber,
        });
      }
    }

    let availableExtraPaisa = recurringExtra + freedMinimumsPaisa;
    const targets = states
      .filter((loan) => loan.balancePaisa > 0)
      .sort((left, right) => compareTargets(left, right, strategy));

    for (const target of targets) {
      if (availableExtraPaisa <= 0) break;
      const paymentPaisa = Math.min(
        target.balancePaisa,
        availableExtraPaisa,
      );
      target.balancePaisa -= paymentPaisa;
      availableExtraPaisa -= paymentPaisa;
      if (target.balancePaisa === 0) {
        target.paidOffMonth = monthNumber;
        payoffOrder.push({
          loanId: target.id,
          lender: target.lender,
          monthCleared: monthNumber,
        });
      }
    }

    const remainingPaisa = states.reduce(
      (sum, loan) => sum + loan.balancePaisa,
      0,
    );
    timeline.push({
      month: addMonths(startMonth, monthNumber),
      remainingPaisa,
    });

    if (remainingPaisa === 0) {
      monthsToDebtFree = monthNumber;
      break;
    }
  }

  return {
    monthsToDebtFree,
    totalInterestPaisa,
    payoffOrder,
    timeline: downsampleTimeline(timeline, MAX_TIMELINE_POINTS),
  };
}
