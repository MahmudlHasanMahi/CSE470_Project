import {
  addMonths,
  daysInMonth,
  monthKeyOf,
  monthStart,
  TZ_OFFSET_MS,
} from '../financial-health/financial-health.calculator';

const DAY_MS = 24 * 60 * 60 * 1000;

export function dhakaDayStart(date = new Date()) {
  const shifted = new Date(date.getTime() + TZ_OFFSET_MS);
  return new Date(
    Date.UTC(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate(),
    ) - TZ_OFFSET_MS,
  );
}

function dueDateForMonth(month, dueDay) {
  // Clamp due days like the 31st to the last day of shorter months.
  const day = Math.min(dueDay, daysInMonth(month));
  return new Date(
    monthStart(month).getTime() + (day - 1) * DAY_MS,
  );
}

export function calculateLoanSchedule({
  principalPaisa,
  annualInterestRate,
  termMonths,
  startDate,
  dueDay,
}) {
  const rate = Number(annualInterestRate);
  if (!Number.isSafeInteger(principalPaisa) || principalPaisa <= 0) {
    throw new RangeError('principalPaisa must be a positive integer');
  }
  if (!Number.isFinite(rate) || rate < 0) {
    throw new RangeError('annualInterestRate must be a non-negative number');
  }
  if (!Number.isInteger(termMonths) || termMonths < 1 || termMonths > 480) {
    throw new RangeError('termMonths must be between 1 and 480');
  }
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
    throw new RangeError('dueDay must be between 1 and 31');
  }
  if (!(startDate instanceof Date) || Number.isNaN(startDate.getTime())) {
    throw new RangeError('startDate must be a valid Date');
  }

  const monthlyRate = rate / 100 / 12;
  // The negative-power form avoids overflow for long, high-interest schedules.
  const regularPaymentPaisa =
    monthlyRate === 0
      ? Math.max(1, Math.round(principalPaisa / termMonths))
      : Math.max(
          1,
          Math.round(
            (principalPaisa * monthlyRate) /
              (1 - (1 + monthlyRate) ** -termMonths),
          ),
        );
  const firstMonth = addMonths(monthKeyOf(startDate), 1);
  const schedule = [];
  let remainingPrincipalPaisa = principalPaisa;

  for (let index = 0; index < termMonths; index++) {
    const interestDuePaisa = Math.round(remainingPrincipalPaisa * monthlyRate);
    // Clear the exact remaining principal on the final row despite prior rounding.
    const principalDuePaisa =
      index === termMonths - 1
        ? remainingPrincipalPaisa
        : Math.min(
            remainingPrincipalPaisa,
            Math.max(regularPaymentPaisa - interestDuePaisa, 0),
          );
    const amountDuePaisa = principalDuePaisa + interestDuePaisa;

    schedule.push({
      number: index + 1,
      dueDate: dueDateForMonth(addMonths(firstMonth, index), dueDay),
      principalDuePaisa,
      interestDuePaisa,
      amountDuePaisa,
    });
    remainingPrincipalPaisa -= principalDuePaisa;
  }

  return { regularPaymentPaisa, schedule };
}
