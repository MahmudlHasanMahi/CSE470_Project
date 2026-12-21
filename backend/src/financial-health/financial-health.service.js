import { Injectable, Dependencies, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { WalletsService } from '../wallets/wallets.service';
import { LoansService } from '../loans/loans.service';
import {
  COMPLETED_STATUSES,
  HISTORY_MONTHS,
  TIMEZONE,
  UNCATEGORIZED_COLOR,
  UNCATEGORIZED_KEY,
  addMonths,
  analyzeMonth,
  categoryLabelOf,
  classifyAll,
  fromPaisa,
  monthKeyOf,
  monthStart,
  parseMonthKey,
  savingsRateOf,
  totalsFor,
  toPaisa,
} from './financial-health.calculator';
import { calculateHealthScore, ratingForScore } from './financial-health.score';

const taka = fromPaisa;
const SNAPSHOT_BACKFILL_MONTHS = 5;

@Injectable()
@Dependencies(PrismaService, WalletsService, LoansService)
export class FinancialHealthService {
  constructor(prisma, walletsService, loansService) {
    this.prisma = prisma;
    this.walletsService = walletsService;
    this.loansService = loansService;
  }

  /* ───────── Public API used by the controller ───────── */

  async getDashboard(userId, monthParam) {
    const { month, wallets, analysis, balance, classified, transactionMonths } =
      await this.getAnalysis(userId, monthParam);
    const debt = await this.getDebtSummary(userId);
    const health = await this.saveHealthSnapshots({
      userId,
      month,
      balance,
      classified,
      transactionMonths,
      activeLoanCount: debt.activeCount,
      totalDebtRemaining: debt.totalRemaining,
    });
    return {
      month,
      isCurrentMonth: analysis.isCurrentMonth,
      currency: 'BDT',
      timezone: TIMEZONE,
      generatedAt: new Date().toISOString(),
      wallets,
      ...this.serialize(analysis),
      health,
      debt,
      dataNotes: this.dataNotes(),
    };
  }

  async getMonthlySummary(userId, monthParam) {
    const { month, analysis } = await this.getAnalysis(userId, monthParam);
    const s = this.serialize(analysis);
    return {
      month,
      isCurrentMonth: analysis.isCurrentMonth,
      summary: s.summary,
      comparison: s.comparison,
      history: s.history,
      projection: s.projection,
      trends: { monthly: s.trends.monthly },
    };
  }

  async getCategoryBreakdown(userId, monthParam) {
    const { month, analysis } = await this.getAnalysis(userId, monthParam);
    const s = this.serialize(analysis);
    return {
      month,
      totalExpenses: s.summary.expenses,
      categories: s.categoryBreakdown,
      categoryTrend: s.trends.categoryTrend,
    };
  }

  async getInsights(userId, monthParam) {
    const { month, analysis } = await this.getAnalysis(userId, monthParam);
    return { month, insights: analysis.insights };
  }

  /* ───────── Shared with the Financial Scenarios module ───────── */

  async getAnalysis(userId, monthParam) {
    const month = this.resolveMonth(monthParam);

    const allWallets = await this.walletsService.findForUser(userId);
    const personalWallets = allWallets.filter(
      (wallet) => wallet.userId === userId && !wallet.departmentId,
    );
    const personalWalletIds = new Set(
      personalWallets.map((wallet) => wallet.id),
    );
    const personal = personalWallets[0] || null;
    const others = allWallets.filter(
      (wallet) => !personalWalletIds.has(wallet.id),
    );

    const txns = await this.prisma.txn.findMany({
      where: {
        occurredAt: {
          gte: monthStart(
            addMonths(month, -(HISTORY_MONTHS + SNAPSHOT_BACKFILL_MONTHS)),
          ),
          lt: monthStart(addMonths(month, 1)),
        },
        AND: [
          {
            OR: [
              ...personalWallets.flatMap(({ id }) => [
                { sourceWalletId: id },
                { destinationWalletId: id },
              ]),
              { createdBy: userId, isManual: true },
            ],
          },
          {
            OR: COMPLETED_STATUSES.map((s) => ({
              status: { equals: s, mode: 'insensitive' },
            })),
          },
        ],
      },
      select: {
        type: true,
        amount: true,
        status: true,
        recurringPaymentId: true,
        categoryId: true,
        category: { select: { id: true, name: true, color: true } },
        occurredAt: true,
        sourceWalletId: true,
        destinationWalletId: true,
        createdBy: true,
        isManual: true,
        sourceWallet: { select: { userId: true, departmentId: true } },
        destinationWallet: { select: { userId: true, departmentId: true } },
      },
    });
    const transactionMonths = new Set(
      txns.map((txn) => monthKeyOf(txn.occurredAt)),
    );
    // A single Prisma OR query returns each matching row once, even if it matches both branches.
    const classified = classifyAll(txns, personalWalletIds, userId);

    const analysis = analyzeMonth({ classified, month });
    const personalBalancePaisa = personalWallets.reduce(
      (sum, wallet) => sum + toPaisa(wallet.balance),
      0,
    );

    return {
      month,
      analysis,
      classified,
      transactionMonths,
      balance: personalBalancePaisa,
      wallets: {
        personal: personal && {
          id: personal.id,
          name:
            personalWallets.length > 1
              ? 'All personal wallets'
              : personal.name,
          balance: taka(personalBalancePaisa),
          currency: personal.currency,
          status: personal.status,
        },
        // Shown separately and NEVER added into the personal figures above.
        departmental: others.map((w) => ({
          id: w.id,
          name: w.name,
          type: w.type,
          balance: taka(toPaisa(w.balance)),
          currency: w.currency,
          status: w.status,
          isDepartment: Boolean(w.departmentId),
          canSpend: w.membership?.canSpend ?? false,
        })),
      },
    };
  }

  async getDebtSummary(userId) {
    return this.loansService.getDebtSummary(userId);
  }

  async saveHealthSnapshots({
    userId,
    month,
    balance,
    classified,
    transactionMonths,
    activeLoanCount,
    totalDebtRemaining,
  }) {
    const previousMonths = [];
    for (let offset = SNAPSHOT_BACKFILL_MONTHS; offset >= 1; offset--) {
      previousMonths.push(addMonths(month, -offset));
    }

    const existing = await this.prisma.financialHealthSnapshot.findMany({
      where: { userId, month: { in: previousMonths } },
      select: { month: true },
    });
    const existingMonths = new Set(existing.map((snapshot) => snapshot.month));
    const monthsToBackfill = previousMonths.filter(
      (key) => !existingMonths.has(key) && transactionMonths.has(key),
    );
    const monthsToSave = [...monthsToBackfill, month];
    const budgets = await this.getBudgetPerformance(userId, monthsToSave);

    for (const key of monthsToSave) {
      const current = totalsFor(classified, key);
      const previousMonthlyExpenses = [];
      // Score against up to three complete preceding months, falling back to this month.
      for (let offset = 3; offset >= 1; offset--) {
        const previous = totalsFor(classified, addMonths(key, -offset));
        if (previous.count > 0) previousMonthlyExpenses.push(previous.expense);
      }

      const score = calculateHealthScore({
        incomePaisa: current.income,
        expensePaisa: current.expense,
        debtPaymentPaisa: current.debtPayment,
        budgetItems: budgets.get(key),
        activeLoanCount,
        personalWalletBalancePaisa: balance,
        previousMonthlyExpenses,
        currentMonthExpensePaisa: current.expense,
      });
      const savingsRate = savingsRateOf(current.income, current.expense);
      const categoryBreakdown = Object.entries(current.byCategory).map(
        ([key, amount]) => {
          const info = current.categoryInfo[key];
          return {
            categoryId: info?.categoryId ?? null,
            name: categoryLabelOf(key, info?.name),
            color:
              key === UNCATEGORIZED_KEY
                ? UNCATEGORIZED_COLOR
                : info?.color ?? null,
            amount: taka(amount),
          };
        },
      );
      const data = {
        score: score.score,
        // The current wallet balance is the best available estimate for historical month-end.
        components: {
          items: score.components,
          categoryBreakdown,
          isEstimate: true,
        },
        income: taka(current.income).toFixed(2),
        expenses: taka(current.expense).toFixed(2),
        debtPayments: taka(current.debtPayment).toFixed(2),
        savingsRate: savingsRate === null ? null : savingsRate.toFixed(1),
        totalDebtRemaining: totalDebtRemaining.toFixed(2),
      };

      await this.prisma.financialHealthSnapshot.upsert({
        where: { userId_month: { userId, month: key } },
        create: { userId, month: key, ...data },
        update: data,
      });
    }

    const previousScore = await this.prisma.financialHealthSnapshot.findUnique({
      where: { userId_month: { userId, month: addMonths(month, -1) } },
      select: { score: true },
    });
    const selected = await this.prisma.financialHealthSnapshot.findUnique({
      where: { userId_month: { userId, month } },
      select: { score: true, components: true },
    });

    return {
      score: selected.score,
      rating: ratingForScore(selected.score),
      components: selected.components.items,
      previousScore: previousScore?.score ?? null,
    };
  }

  async getBudgetPerformance(userId, months) {
    if (!months.length) return new Map();

    const rows = await this.prisma.budget.findMany({
      where: { userId, month: { in: months } },
      select: {
        month: true,
        items: { select: { categoryId: true, limitAmount: true } },
      },
    });
    const budgets = new Map(rows.map((row) => [row.month, row.items]));
    if (!rows.length) return budgets;

    const sortedMonths = [...months].sort();
    const myWallet = {
      OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
    };
    const txns = await this.prisma.txn.findMany({
      where: {
        status: 'posted',
        destinationWalletId: null,
        occurredAt: {
          gte: monthStart(sortedMonths[0]),
          lt: monthStart(addMonths(sortedMonths[sortedMonths.length - 1], 1)),
        },
        OR: [
          { sourceWalletId: { not: null }, createdBy: userId },
          { sourceWalletId: { not: null }, sourceWallet: myWallet },
          // Cash spending has no source wallet, so attribute it to the creator.
          { paymentMethod: 'CASH', createdBy: userId },
        ],
      },
      select: { categoryId: true, amount: true, occurredAt: true },
    });

    const spentByMonthAndCategory = new Map();
    for (const txn of txns) {
      const key = `${monthKeyOf(txn.occurredAt)}:${txn.categoryId || ''}`;
      spentByMonthAndCategory.set(
        key,
        (spentByMonthAndCategory.get(key) || 0) + toPaisa(txn.amount),
      );
    }

    for (const [key, items] of budgets) {
      budgets.set(
        key,
        items.map((item) => ({
          limitPaisa: toPaisa(item.limitAmount),
          spentPaisa:
            spentByMonthAndCategory.get(`${key}:${item.categoryId}`) || 0,
        })),
      );
    }
    return budgets;
  }

  async getScoreHistory(userId, monthsParam) {
    const rawMonths =
      monthsParam === undefined || monthsParam === ''
        ? '6'
        : String(monthsParam);
    const months = Number(rawMonths);
    if (
      !/^\d+$/.test(rawMonths) ||
      !Number.isInteger(months) ||
      months < 1 ||
      months > 12
    ) {
      throw new BadRequestException(
        'months must be an integer between 1 and 12',
      );
    }
    const currentMonth = monthKeyOf(new Date());
    const rows = await this.prisma.financialHealthSnapshot.findMany({
      where: {
        userId,
        month: { gte: addMonths(currentMonth, 1 - months), lte: currentMonth },
      },
      orderBy: { month: 'asc' },
      select: { month: true, score: true },
    });
    return rows.map(({ month, score }) => ({
      month,
      score,
      rating: ratingForScore(score),
    }));
  }

  /* ───────── Helpers ───────── */

  resolveMonth(monthParam) {
    const current = monthKeyOf(new Date());
    if (monthParam === undefined || monthParam === null || monthParam === '')
      return current;
    if (!parseMonthKey(monthParam)) {
      throw new BadRequestException(
        'month must look like YYYY-MM, for example 2026-11',
      );
    }
    if (monthParam > current) {
      throw new BadRequestException('month cannot be in the future');
    }
    return monthParam;
  }

  /** paisa (internal) -> taka (what the API returns). */
  serialize(a) {
    const s = a.summary;
    const h = a.history;
    const p = a.projection;
    const orNull = (v) => (v === null || v === undefined ? null : taka(v));
    return {
      summary: {
        income: taka(s.income),
        expenses: taka(s.expense),
        debtPayments: taka(s.debtPayment),
        recurringExpenses: taka(s.recurringExpense),
        remaining: taka(s.remaining),
        savings: taka(s.savings),
        deficit: taka(s.deficit),
        savingsRate: s.savingsRate,
        transactionCount: s.transactionCount,
        incomeBySource: Object.fromEntries(
          Object.entries(s.incomeBySource).map(([k, v]) => [k, taka(v)]),
        ),
      },
      comparison: {
        previousMonth: a.previous.month,
        basis: a.previous.basis, // 'same_period' while the month is in progress
        previousExpenses: taka(a.previous.expense),
        previousFullMonthExpenses: taka(a.previous.fullMonthExpense),
        previousDebtPayments: taka(a.previous.debtPayment),
        expenseChangePercent:
          a.previous.expenseChangePercent === null
            ? null
            : Math.round(a.previous.expenseChangePercent * 10) / 10,
        previousSavingsRate: a.previous.savingsRate,
        savingsRateChange:
          s.savingsRate !== null && a.previous.savingsRate !== null
            ? Math.round((s.savingsRate - a.previous.savingsRate) * 10) / 10
            : null,
        hasPreviousData: a.previous.hasData,
      },
      history: {
        monthsConsidered: h.monthsConsidered,
        hasEnoughHistory: h.hasEnoughHistory,
        averageMonthlyExpenses: orNull(h.averageExpense),
        averageMonthlyIncome: orNull(h.averageIncome),
        averageSavingsRate: h.averageSavingsRate,
      },
      projection: p && {
        expenses: taka(p.expense),
        income: taka(p.income),
        incomeIsEstimated: p.incomeIsEstimated,
        savings: taka(p.savings),
        savingsRate: p.savingsRate,
        method: p.method,
        confidence: p.confidence,
        dayOfMonth: p.dayOfMonth,
        daysInMonth: p.daysInMonth,
        isEstimate: true,
      },
      categoryBreakdown: a.categories.map((c) => ({
        key: c.key,
        categoryId: c.categoryId,
        name: c.name,
        color: c.color,
        amount: taka(c.amount),
        previousAmount: taka(c.previousAmount),
        change: taka(c.change),
        changePercent:
          c.changePercent === null
            ? null
            : Math.round(c.changePercent * 10) / 10,
        shareOfExpenses: c.shareOfExpenses,
      })),
      trends: {
        monthly: a.trends.monthly.map(({ debtPayment, ...m }) => ({
          ...m,
          income: taka(m.income),
          expense: taka(m.expense),
          debtPayments: taka(debtPayment),
          savings: taka(m.savings),
        })),
        categoryTrend: {
          categories: a.trends.categoryTrend.categories,
          rows: a.trends.categoryTrend.rows.map((row) =>
            Object.fromEntries(
              Object.entries(row).map(([k, v]) => [
                k,
                k === 'month' ? v : taka(v),
              ]),
            ),
          ),
        },
      },
      insights: a.insights,
    };
  }

  /** Plain-language rules the numbers were built on, shown in the UI. */
  dataNotes() {
    return [
      'Only posted or completed transactions touching your personal wallet or manually recorded by you without a wallet are counted; pending, failed and rejected transactions are ignored.',
      'Money leaving your personal wallet for another person, a department wallet, or a normal expense counts as an expense.',
      'Money moved between your own wallets is neither income nor expense.',
      'Income entries, deposits and payins count as income; incoming transfers from department wallets also count as salary.',
      'Loan disbursements are ignored, and loan repayments count as debt-payment expenses.',
      'Outgoing settlements count as expenses; incoming settlements are ignored.',
      'Shared expenses and IOUs are not counted as loans or debt.',
      'Expenses without a category are grouped under Others; a category hint appears only when they exceed 20% of expenses.',
    ];
  }
}
