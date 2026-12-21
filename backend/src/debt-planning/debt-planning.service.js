import {
  BadRequestException,
  Dependencies,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FinancialHealthService } from '../financial-health/financial-health.service';
import {
  UNCATEGORIZED_KEY,
  addMonths,
  categoryLabelOf,
  fromPaisa,
  totalsFor,
  toPaisa,
} from '../financial-health/financial-health.calculator';
import { LoansService } from '../loans/loans.service';
import { simulateRepayment } from './debt-planning.calculator';

const PLAN_DEFINITIONS = [
  { key: 'current', name: 'Current', cutPercent: 0 },
  { key: 'moderate', name: 'Moderate', cutPercent: 20 },
  { key: 'aggressive', name: 'Aggressive', cutPercent: 30 },
];

const toTaka = fromPaisa;
const roundPaisa = (amount) => Math.round(amount);

@Injectable()
@Dependencies(LoansService, FinancialHealthService, PrismaService)
export class DebtPlanningService {
  constructor(loansService, financialHealthService, prisma) {
    this.loansService = loansService;
    this.financialHealthService = financialHealthService;
    this.prisma = prisma;
  }

  async getPlan(userId, strategyParam, includeSurplusParam) {
    const strategy = this.parseStrategy(strategyParam);
    const includeSurplus = this.parseIncludeSurplus(includeSurplusParam);
    const userLoans = await this.loansService.list(userId);
    const activeLoans = userLoans
      .filter((loan) => loan.status === 'active')
      .map((loan) => ({
        id: loan.id,
        lender: loan.lenderName,
        remainingPrincipalPaisa: toPaisa(loan.remainingPrincipal),
        annualInterestRate: Number(loan.annualInterestRate),
        monthlyPaymentPaisa: toPaisa(loan.monthlyPayment),
      }));

    if (activeLoans.length === 0) {
      return {
        hasDebt: false,
        message: 'You have no active loans to plan repayments for.',
      };
    }

    const { month, classified } =
      await this.financialHealthService.getAnalysis(userId);
    const previousMonths = [3, 2, 1].map((offset) =>
      addMonths(month, -offset),
    );
    const monthTotals = previousMonths
      .map((key) => ({ key, totals: totalsFor(classified, key) }))
      .filter(({ totals }) => totals.count > 0);
    const monthsConsidered = monthTotals.length;
    const average = (field) =>
      monthsConsidered
        ? roundPaisa(
            monthTotals.reduce((sum, row) => sum + row.totals[field], 0) /
              monthsConsidered,
          )
        : 0;
    const avgIncomePaisa = average('income');
    const avgExpensesPaisa = monthsConsidered
      ? roundPaisa(
          monthTotals.reduce(
            (sum, row) =>
              sum + row.totals.expense - row.totals.debtPayment,
            0,
          ) / monthsConsidered,
        )
      : 0;
    const minimumDebtPaymentsPaisa = activeLoans.reduce(
      (sum, loan) => sum + loan.monthlyPaymentPaisa,
      0,
    );
    const surplusPaisa =
      avgIncomePaisa - avgExpensesPaisa - minimumDebtPaymentsPaisa;

    const includedMonthKeys = new Set(monthTotals.map(({ key }) => key));
    const categoryTotals = new Map();
    for (const txn of classified) {
      if (
        !includedMonthKeys.has(txn.month) ||
        txn.kind !== 'expense' ||
        txn.source === 'debt_payment'
      ) {
        continue;
      }
      const current = categoryTotals.get(txn.categoryKey) || {
        amount: 0,
        name: txn.categoryName,
      };
      current.amount += txn.amount;
      categoryTotals.set(txn.categoryKey, current);
    }

    const categories = [...categoryTotals].map(([categoryId, category]) => ({
      categoryId,
      name: categoryLabelOf(categoryId, category.name),
      averagePaisa: roundPaisa(
        category.amount / Math.max(monthsConsidered, 1),
      ),
    }));
    const categoryAverageTotal = categories.reduce(
      (sum, category) => sum + category.averagePaisa,
      0,
    );
    if (categories.length > 0) {
      // Reconcile per-category rounding so the category advice matches the overall average.
      const largest = categories.reduce((best, category) =>
        category.averagePaisa > best.averagePaisa ? category : best,
      );
      largest.averagePaisa += avgExpensesPaisa - categoryAverageTotal;
    }

    const uncategorizedPaisa =
      categories.find((category) => category.categoryId === UNCATEGORIZED_KEY)
        ?.averagePaisa ?? 0;
    const categorized =
      avgExpensesPaisa <= 0 ||
      uncategorizedPaisa * 100 <= avgExpensesPaisa * 70;

    const namedCategories = await this.addCategoryNames(userId, categories);
    const rankedCategories = namedCategories.sort(
      (left, right) =>
        right.averagePaisa - left.averagePaisa ||
        left.name.localeCompare(right.name),
    );
    const topCategories = categorized ? rankedCategories.slice(0, 5) : [];
    const categoryCutTargets = categorized
      ? this.buildCategoryCutTargets(rankedCategories)
      : [];
    const availableSurplusPaisa = includeSurplus
      ? Math.max(surplusPaisa, 0)
      : 0;
    const baselineExtraPaisa = availableSurplusPaisa;
    const baselineSimulation = simulateRepayment({
      loans: activeLoans,
      extraPaisa: baselineExtraPaisa,
      strategy,
      startMonth: month,
    });

    const plans = PLAN_DEFINITIONS.map((definition) => {
      const cutExtraPaisa = roundPaisa(
        (avgExpensesPaisa * definition.cutPercent) / 100,
      );
      const extraPaisa = cutExtraPaisa + availableSurplusPaisa;
      const simulation = simulateRepayment({
        loans: activeLoans,
        extraPaisa,
        strategy,
        startMonth: month,
      });
      return {
        key: definition.key,
        name: definition.name,
        cutPercent: definition.cutPercent,
        extraPerMonth: toTaka(extraPaisa),
        monthsToDebtFree: simulation.monthsToDebtFree,
        debtFreeMonth:
          simulation.monthsToDebtFree === null
            ? null
            : addMonths(month, simulation.monthsToDebtFree),
        totalInterest: toTaka(simulation.totalInterestPaisa),
        interestSavedVsCurrent: toTaka(
          baselineSimulation.totalInterestPaisa -
            simulation.totalInterestPaisa,
        ),
        monthsSavedVsCurrent:
          baselineSimulation.monthsToDebtFree === null ||
          simulation.monthsToDebtFree === null
            ? null
            : baselineSimulation.monthsToDebtFree -
              simulation.monthsToDebtFree,
        categoryCuts: categorized
          ? this.serializeCategoryCuts(
              categoryCutTargets,
              definition.cutPercent,
              cutExtraPaisa,
              availableSurplusPaisa,
            )
          : [],
        timeline: simulation.timeline.map((point) => ({
          month: point.month,
          remaining: toTaka(point.remainingPaisa),
        })),
      };
    });

    const moderateCutPaisa = roundPaisa((avgExpensesPaisa * 20) / 100);
    const moderateExtraPaisa = moderateCutPaisa + availableSurplusPaisa;
    const moderateAvalanche = simulateRepayment({
      loans: activeLoans,
      extraPaisa: moderateExtraPaisa,
      strategy: 'avalanche',
      startMonth: month,
    });
    const moderateSnowball = simulateRepayment({
      loans: activeLoans,
      extraPaisa: moderateExtraPaisa,
      strategy: 'snowball',
      startMonth: month,
    });

    const warnings = [];
    if (minimumDebtPaymentsPaisa > avgIncomePaisa) {
      warnings.push('Minimum loan payments exceed your average monthly income.');
    }
    if (surplusPaisa < 0) {
      warnings.push('Your average monthly surplus is negative after minimum payments.');
    }
    if (monthsConsidered < 1) {
      warnings.push('There is less than one full month of transaction history.');
    }

    return {
      hasDebt: true,
      summary: {
        avgIncome: toTaka(avgIncomePaisa),
        avgExpenses: toTaka(avgExpensesPaisa),
        minimumDebtPayments: toTaka(minimumDebtPaymentsPaisa),
        surplus: toTaka(surplusPaisa),
        warnings,
      },
      cuts: {
        categorized,
        categories: topCategories.map((category) => ({
          categoryId:
            category.categoryId === UNCATEGORIZED_KEY
              ? null
              : category.categoryId,
          name: category.name,
          averageMonthlySpend: toTaka(category.averagePaisa),
          shareOfExpenses:
            avgExpensesPaisa > 0
              ? Math.round(
                  (category.averagePaisa / avgExpensesPaisa) * 1000,
                ) / 10
              : 0,
        })),
      },
      plans,
      strategyComparison: {
        basedOnPlan: 'moderate',
        snowball: this.serializeStrategyComparison(
          moderateSnowball,
          month,
        ),
        avalanche: this.serializeStrategyComparison(
          moderateAvalanche,
          month,
        ),
        cheaper:
          moderateAvalanche.totalInterestPaisa <
          moderateSnowball.totalInterestPaisa
            ? 'avalanche'
            : moderateSnowball.totalInterestPaisa <
                moderateAvalanche.totalInterestPaisa
              ? 'snowball'
              : 'same',
      },
    };
  }

  parseStrategy(strategy) {
    const value = strategy || 'avalanche';
    if (!['avalanche', 'snowball'].includes(value)) {
      throw new BadRequestException(
        'strategy must be avalanche or snowball',
      );
    }
    return value;
  }

  parseIncludeSurplus(value) {
    if (value === undefined || value === null || value === '') return false;
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    throw new BadRequestException('includeSurplus must be true or false');
  }

  async addCategoryNames(userId, categories) {
    const categoryIds = categories
      .filter(
        ({ categoryId, name }) =>
          categoryId !== UNCATEGORIZED_KEY && !name,
      )
      .map(({ categoryId }) => categoryId);
    const categoryRows = categoryIds.length
      ? await this.prisma.category.findMany({
          where: {
            id: { in: categoryIds },
            OR: [{ userId: null }, { userId }],
          },
          select: { id: true, name: true },
        })
      : [];
    const names = new Map(
      categoryRows.map((category) => [category.id, category.name]),
    );

    return categories.map((category) => ({
      ...category,
      name:
        category.categoryId === UNCATEGORIZED_KEY
          ? 'Uncategorized'
          : category.name || names.get(category.categoryId) || 'Uncategorized',
    }));
  }

  buildCategoryCutTargets(categories) {
    if (categories.length <= 5) return categories;

    const top = categories.slice(0, 5);
    const remainder = categories.slice(5);
    const otherAveragePaisa = remainder.reduce(
      (sum, category) => sum + category.averagePaisa,
      0,
    );
    if (otherAveragePaisa > 0) {
      top.push({
        categoryId: null,
        name: 'Other categories',
        averagePaisa: otherAveragePaisa,
      });
    }
    return top;
  }

  serializeCategoryCuts(
    categories,
    cutPercent,
    totalCutPaisa,
    surplusContributionPaisa,
  ) {
    const entries =
      cutPercent > 0
        ? categories.map((category) => ({
            categoryId:
              category.categoryId === UNCATEGORIZED_KEY
                ? null
                : category.categoryId,
            name: category.name,
            averageMonthlySpend: toTaka(category.averagePaisa),
            suggestedCut: toTaka(
              roundPaisa((category.averagePaisa * cutPercent) / 100),
            ),
          }))
        : [];
    const allocatedPaisa = entries.reduce(
      (sum, entry) => sum + toPaisa(entry.suggestedCut),
      0,
    );
    if (entries.length > 0 && allocatedPaisa !== totalCutPaisa) {
      const largest = entries.reduce((best, entry) =>
        toPaisa(entry.averageMonthlySpend) >
        toPaisa(best.averageMonthlySpend)
          ? entry
          : best,
      );
      largest.suggestedCut = toTaka(
        toPaisa(largest.suggestedCut) + totalCutPaisa - allocatedPaisa,
      );
    }
    if (surplusContributionPaisa > 0) {
      entries.push({
        categoryId: null,
        name: 'Monthly surplus contribution',
        averageMonthlySpend: 0,
        suggestedCut: toTaka(surplusContributionPaisa),
        source: 'surplus',
      });
    }
    return entries;
  }

  serializeStrategyComparison(simulation, currentMonth) {
    return {
      debtFreeMonth:
        simulation.monthsToDebtFree === null
          ? null
          : addMonths(currentMonth, simulation.monthsToDebtFree),
      totalInterest: toTaka(simulation.totalInterestPaisa),
      payoffOrder: simulation.payoffOrder,
    };
  }
}
