import { Injectable, Dependencies, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  EXPENSE_TYPES,
  INCOME_TYPES,
  IncomeExpenseService,
  flowType,
  publicMethod,
} from '../transactions/income-expense.service';
import { RecurringPaymentsService } from '../recurring-payments/recurring-payment.service';
import {
  addDaysKey,
  dhakaCurrentMonth,
  dhakaDateKey,
  dhakaDayStart,
  dhakaToday,
  monthRangeDhaka,
  parseDateKey,
  parseMonthKey,
  weekRangeDhaka,
} from '../lib/dhaka-time';
import { ZERO, dec, money } from '../lib/money';

const TOP_CATEGORIES = 5;
const MAX_CSV_ROWS = 1000;
const MAX_FORECAST_DAYS = 90;

const toNumber = (d) => Number(dec(d).toFixed(2));
const pct = (part, whole) =>
  whole.gt(0) ? Number(part.div(whole).mul(100).toFixed(1)) : null;

const keyLabel = (key, withYear = true) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
};

// Recurring due dates are stored as UTC midnight of the chosen calendar day
// (same convention as the auto-pay job), so the UTC date part is the day.
const dueKey = (date) => date.toISOString().slice(0, 10);

@Injectable()
@Dependencies(PrismaService, IncomeExpenseService, RecurringPaymentsService)
export class ReportsService {
  constructor(prisma, incomeExpense, recurring) {
    this.prisma = prisma;
    this.incomeExpense = incomeExpense;
    this.recurring = recurring;
  }

  /* ───────── weekly / monthly summary ───────── */

  async summary(userId, query = {}) {
    const period = query.period || 'monthly';
    if (period !== 'weekly' && period !== 'monthly') {
      throw new BadRequestException('period must be "weekly" or "monthly"');
    }
    const dateKey = query.date || dhakaToday();
    parseDateKey(dateKey, 'date');

    const range =
      period === 'weekly' ? weekRangeDhaka(dateKey) : monthRangeDhaka(dateKey.slice(0, 7));

    const txns = await this.prisma.txn.findMany({
      where: {
        createdBy: userId,
        status: 'posted',
        type: { in: [...INCOME_TYPES, ...EXPENSE_TYPES] },
        occurredAt: { gte: range.start, lt: range.end },
      },
      include: { category: { select: { id: true, name: true, color: true } } },
      orderBy: { occurredAt: 'asc' },
    });

    let income = ZERO;
    let expenses = ZERO;
    const byCategory = new Map();

    for (const t of txns) {
      const type = flowType(t.type);
      const amount = dec(t.amount);
      if (type === 'income') income = income.add(amount);
      else expenses = expenses.add(amount);

      const key = `${type}:${t.categoryId || 'uncategorized'}`;
      const entry = byCategory.get(key) || {
        categoryId: t.category?.id || null,
        name: t.category?.name || 'Uncategorized',
        color: t.category?.color || '#6B6080',
        type,
        amount: ZERO,
        count: 0,
      };
      entry.amount = entry.amount.add(amount);
      entry.count += 1;
      byCategory.set(key, entry);
    }

    const net = income.sub(expenses);
    const breakdown = (type, total) =>
      [...byCategory.values()]
        .filter((c) => c.type === type)
        .sort((a, b) => b.amount.cmp(a.amount))
        .map((c) => ({
          categoryId: c.categoryId,
          name: c.name,
          color: c.color,
          type: c.type,
          amount: money(c.amount),
          count: c.count,
          sharePct: pct(c.amount, total) ?? 0,
        }));

    const expenseBreakdown = breakdown('expense', expenses);
    const incomeBreakdown = breakdown('income', income);

    const label =
      period === 'weekly'
        ? `${keyLabel(range.startKey, false)} – ${keyLabel(range.endKey)}`
        : new Date(`${range.startKey}T00:00:00Z`).toLocaleDateString('en-US', {
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          });

    return {
      period,
      date: dateKey,
      label,
      startDate: range.startKey,
      endDate: range.endKey,
      income: money(income),
      expenses: money(expenses),
      netSavings: money(net),
      // null when there is no income to compare against
      savingsRate: pct(net, income),
      transactionCount: txns.length,
      topCategories: expenseBreakdown.slice(0, TOP_CATEGORIES),
      categoryBreakdown: { expense: expenseBreakdown, income: incomeBreakdown },
      // Rows for CSV export / printing (newest last).
      transactions: txns.slice(-MAX_CSV_ROWS).map((t) => ({
        id: t.id,
        reference: t.reference,
        date: dhakaDateKey(t.occurredAt),
        type: flowType(t.type),
        category: t.category?.name || 'Uncategorized',
        paymentMethod: publicMethod(t.paymentMethod),
        description: t.description ?? '',
        amount: money(t.amount),
      })),
      truncated: txns.length > MAX_CSV_ROWS,
    };
  }

  /* ───────── cash-flow forecast ───────── */

  resolveWindow(query) {
    const today = dhakaToday();
    if (query.days !== undefined && query.days !== '') {
      const days = Number(query.days);
      if (!Number.isInteger(days) || days < 1 || days > MAX_FORECAST_DAYS) {
        throw new BadRequestException(`days must be a whole number from 1 to ${MAX_FORECAST_DAYS}`);
      }
      return { mode: 'days', month: null, startKey: today, endKey: addDaysKey(today, days - 1) };
    }

    const month = query.month || dhakaCurrentMonth();
    parseMonthKey(month);
    const { endKey } = monthRangeDhaka(month);
    if (endKey < today) throw new BadRequestException('month is in the past');
    // The projection always starts today, so a future month includes the
    // recurring items due before it begins.
    return { mode: 'month', month, startKey: today, endKey };
  }

  async forecast(userId, query = {}) {
    const window = this.resolveWindow(query);
    const { net: recordedBalance } = await this.incomeExpense.getRecordedNetFunds(userId);

    const schedules = await this.prisma.recurringPayment.findMany({
      where: { userId, isActive: true, status: 'ACTIVE' },
      include: { category: { select: { id: true, name: true, color: true } } },
    });

    // Occurrences already recorded as transactions (linked by
    // recurringPaymentId, on the due day) are not counted again. Look back to
    // the oldest pending due date so recorded overdue items are matched too.
    const earliestKey = schedules.reduce(
      (min, s) => (dueKey(s.nextDueDate) < min ? dueKey(s.nextDueDate) : min),
      window.startKey,
    );
    const recorded = schedules.length
      ? await this.prisma.txn.findMany({
          where: {
            createdBy: userId,
            recurringPaymentId: { in: schedules.map((s) => s.id) },
            occurredAt: { gte: dhakaDayStart(earliestKey) },
          },
          select: { recurringPaymentId: true, occurredAt: true },
        })
      : [];
    const recordedKeys = new Set(
      recorded.map((t) => `${t.recurringPaymentId}|${dhakaDateKey(t.occurredAt)}`),
    );

    const occurrences = [];
    const overdue = [];
    for (const rp of schedules) {
      const endLimit = rp.endDate ? dueKey(rp.endDate) : null;
      let due = new Date(rp.nextDueDate);
      for (let guard = 0; guard < 5000; guard++) {
        const key = dueKey(due);
        if (key > window.endKey || (endLimit && key > endLimit)) break;
        const item = {
          recurringPaymentId: rp.id,
          name: rp.name,
          type: rp.type === 'income' ? 'income' : 'expense',
          amount: money(rp.amount),
          date: key,
          frequency: rp.frequency.toLowerCase(),
          category: rp.category,
        };
        if (key < window.startKey) {
          // Due in the past but the schedule has not moved on yet.
          if (!recordedKeys.has(`${rp.id}|${key}`)) overdue.push(item);
        } else if (!recordedKeys.has(`${rp.id}|${key}`)) {
          occurrences.push(item);
        }
        due = this.recurring.addInterval(due, rp.frequency);
      }
    }
    occurrences.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

    // Daily projected balance series.
    const perDay = new Map();
    for (const o of occurrences) {
      const day = perDay.get(o.date) || { income: ZERO, expense: ZERO };
      if (o.type === 'income') day.income = day.income.add(o.amount);
      else day.expense = day.expense.add(o.amount);
      perDay.set(o.date, day);
    }

    let balance = recordedBalance;
    let expectedIncome = ZERO;
    let expectedExpenses = ZERO;
    let lowest = { date: window.startKey, balance: recordedBalance };
    const series = [];
    for (let key = window.startKey; key <= window.endKey; key = addDaysKey(key, 1)) {
      const day = perDay.get(key) || { income: ZERO, expense: ZERO };
      expectedIncome = expectedIncome.add(day.income);
      expectedExpenses = expectedExpenses.add(day.expense);
      balance = balance.add(day.income).sub(day.expense);
      if (balance.lt(lowest.balance)) lowest = { date: key, balance };
      series.push({
        date: key,
        label: keyLabel(key, false),
        income: toNumber(day.income),
        expense: toNumber(day.expense),
        balance: toNumber(balance),
      });
    }

    return {
      mode: window.mode,
      month: window.month,
      currency: 'BDT',
      startDate: window.startKey,
      endDate: window.endKey,
      recordedBalance: money(recordedBalance),
      expectedIncome: money(expectedIncome),
      expectedExpenses: money(expectedExpenses),
      projectedBalance: money(balance),
      lowestBalance: { date: lowest.date, balance: money(lowest.balance) },
      goesNegative: lowest.balance.lt(0),
      occurrences,
      // Past due dates that were not recorded (informational, not in the projection).
      overdue: overdue.sort((a, b) => a.date.localeCompare(b.date)).slice(-50),
      overdueCount: overdue.length,
      series,
    };
  }
}
