import {
  Injectable,
  Dependencies,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FinancialHealthService } from '../financial-health/financial-health.service';
import {
  addMonths,
  toPaisa,
  totalsFor,
} from '../financial-health/financial-health.calculator';
import { calculateHealthScore } from '../financial-health/financial-health.score';
import {
  CHANGE_TYPES,
  serializeSimulation,
  simulate,
} from './financial-scenarios.calculator';

const MAX_ITEMS = 20;
const DEFAULT_HORIZON_MONTHS = 12;
const AMOUNT_PATTERN = /^\d{1,12}(\.\d{1,2})?$/;
const PERCENT_PATTERN = /^-?\d{1,4}(\.\d{1,2})?$/;
const AMOUNT_TYPES = new Set([
  'NEW_MONTHLY_EXPENSE',
  'ONE_TIME_PURCHASE',
  'ADD_EXPENSE',
  'REDUCE_EXPENSE',
  'ADD_INCOME',
]);
const PERCENT_TYPES = new Set([
  'INCOME_CHANGE_PERCENT',
  'CATEGORY_CUT_PERCENT',
]);

@Injectable()
@Dependencies(PrismaService, FinancialHealthService)
export class FinancialScenariosService {
  constructor(prisma, financialHealthService) {
    this.prisma = prisma;
    this.financialHealthService = financialHealthService;
  }

  async loadBaseline(userId) {
    const { month, balance, classified } =
      await this.financialHealthService.getAnalysis(userId);
    const previousMonths = [3, 2, 1].map((offset) => addMonths(month, -offset));
    const monthTotals = previousMonths
      .map((key) => ({ key, totals: totalsFor(classified, key) }))
      .filter(({ totals }) => totals.count > 0);

    if (monthTotals.length === 0) {
      throw new BadRequestException('Not enough history');
    }

    const average = (field) =>
      Math.round(
        monthTotals.reduce((sum, row) => sum + row.totals[field], 0) /
          monthTotals.length,
      );
    const categoryTotals = new Map();
    const consideredMonths = new Set(monthTotals.map(({ key }) => key));

    for (const transaction of classified) {
      if (
        !consideredMonths.has(transaction.month) ||
        transaction.kind !== 'expense' ||
        transaction.source === 'debt_payment'
      ) {
        continue;
      }
      categoryTotals.set(
        transaction.categoryKey,
        (categoryTotals.get(transaction.categoryKey) || 0) + transaction.amount,
      );
    }

    const expensesByCategoryPaisa = Object.fromEntries(
      [...categoryTotals].map(([categoryId, amount]) => [
        categoryId,
        Math.round(amount / monthTotals.length),
      ]),
    );
    const currentTotals = totalsFor(classified, month);
    const debt = await this.financialHealthService.getDebtSummary(userId);
    const budgetPerformance =
      await this.financialHealthService.getBudgetPerformance(userId, [month]);

    return {
      baseline: {
        currentMonth: month,
        walletBalancePaisa: balance,
        incomePaisa: average('income'),
        nonDebtExpensePaisa: Math.round(
          monthTotals.reduce(
            (sum, row) => sum + row.totals.expense - row.totals.debtPayment,
            0,
          ) / monthTotals.length,
        ),
        debtPaymentPaisa: average('debtPayment'),
        expensesByCategoryPaisa,
        monthsConsidered: monthTotals.length,
        confidence: monthTotals.length < 3 ? 'low' : 'high',
        todayIncomePaisa: currentTotals.income,
        todayDebtPaymentPaisa: currentTotals.debtPayment,
        budgetItems: budgetPerformance.get(month) ?? null,
        activeLoanCount: debt.activeCount,
      },
    };
  }

  async getBaseline(userId) {
    const { baseline } = await this.loadBaseline(userId);
    const result = simulate(baseline, [], DEFAULT_HORIZON_MONTHS);
    return this.serialize(result, baseline, DEFAULT_HORIZON_MONTHS);
  }

  async calculate(userId, body) {
    const horizonMonths = this.parseHorizon(body?.horizonMonths);
    const items = this.parseItems(body?.items, horizonMonths, { min: 0 });
    await this.validateCategories(userId, items);
    return this.runSimulation(userId, horizonMonths, items);
  }

  async runSimulation(userId, horizonMonths, items) {
    const { baseline } = await this.loadBaseline(userId);
    const result = simulate(baseline, items, horizonMonths);
    return this.serialize(result, baseline, horizonMonths);
  }

  serialize(result, baseline, horizonMonths) {
    const healthFor = (path) =>
      calculateHealthScore({
        incomePaisa: path.averageMonthlyIncomePaisa,
        expensePaisa: path.averageMonthlyExpensePaisa,
        debtPaymentPaisa: baseline.todayDebtPaymentPaisa,
        debtLoadIncomePaisa: baseline.todayIncomePaisa,
        budgetItems: baseline.budgetItems,
        activeLoanCount: baseline.activeLoanCount,
        personalWalletBalancePaisa: baseline.walletBalancePaisa,
        previousMonthlyExpenses: [],
        currentMonthExpensePaisa: path.averageMonthlyExpensePaisa,
      });
    const before = healthFor(result.baseline);
    const after = healthFor(result.scenario);

    return serializeSimulation(result, baseline, horizonMonths, {
      before,
      after,
    });
  }

  async create(userId, body) {
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) {
      throw new BadRequestException('name is required (1-100 characters)');
    }
    const description = this.optionalText(
      body?.description,
      500,
      'description',
    );
    const horizonMonths = this.parseHorizon(body?.horizonMonths);
    const items = this.parseItems(body?.items, horizonMonths, { min: 1 });
    await this.validateCategories(userId, items);

    const saved = await this.prisma.financialScenario.create({
      data: {
        userId,
        name,
        description,
        horizonMonths,
        items: { create: items.map((item) => item.forDb) },
      },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    return this.presentScenario(saved);
  }

  async findAll(userId) {
    const rows = await this.prisma.financialScenario.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    return rows.map((row) => this.presentScenario(row));
  }

  async findOne(userId, id) {
    const row = await this.prisma.financialScenario.findFirst({
      where: { id, userId },
      include: { items: { orderBy: { createdAt: 'asc' } } },
    });
    if (!row) throw new NotFoundException('Scenario not found');

    const items = row.items.map((item) => ({
      changeType: item.changeType,
      amount: toPaisa(item.amount),
      percent: item.percent === null ? null : Number(item.percent.toString()),
      startMonth: item.startMonth ?? 1,
      categoryId: item.categoryId,
    }));
    return {
      ...this.presentScenario(row),
      impact: await this.runSimulation(userId, row.horizonMonths, items),
    };
  }

  async remove(userId, id) {
    const { count } = await this.prisma.financialScenario.deleteMany({
      where: { id, userId },
    });
    if (count === 0) throw new NotFoundException('Scenario not found');
    return { deleted: true, id };
  }

  parseHorizon(value) {
    const horizonMonths = value ?? DEFAULT_HORIZON_MONTHS;
    if (
      !Number.isInteger(horizonMonths) ||
      horizonMonths < 3 ||
      horizonMonths > 36
    ) {
      throw new BadRequestException(
        'horizonMonths must be an integer between 3 and 36',
      );
    }
    return horizonMonths;
  }

  optionalText(value, max, field) {
    if (value === undefined || value === null || value === '') return null;
    if (typeof value !== 'string' || value.trim().length > max) {
      throw new BadRequestException(
        `${field} must be text up to ${max} characters`,
      );
    }
    return value.trim();
  }

  parseItems(raw, horizonMonths, { min }) {
    if (raw === undefined || raw === null) raw = [];
    if (!Array.isArray(raw)) {
      throw new BadRequestException('items must be a list');
    }
    if (raw.length < min) {
      throw new BadRequestException('Add at least one change');
    }
    if (raw.length > MAX_ITEMS) {
      throw new BadRequestException(
        `A scenario can have at most ${MAX_ITEMS} changes`,
      );
    }

    return raw.map((item, index) => {
      const at = `items[${index}]`;
      if (!item || !CHANGE_TYPES.includes(item.changeType)) {
        throw new BadRequestException(
          `${at}.changeType must be one of ${CHANGE_TYPES.join(', ')}`,
        );
      }

      const requiresAmount = AMOUNT_TYPES.has(item.changeType);
      let amount = null;
      let amountText = null;
      if (requiresAmount) {
        amountText = String(item.amount ?? '').trim();
        if (!AMOUNT_PATTERN.test(amountText)) {
          throw new BadRequestException(
            `${at}.amount must match the supported money format`,
          );
        }
        amount = toPaisa(amountText);
      }

      const requiresPercent = PERCENT_TYPES.has(item.changeType);
      let percent = null;
      let percentText = null;
      if (requiresPercent) {
        const percentInput = String(item.percent ?? '').trim();
        percent = Number(percentInput);
        const minPercent =
          item.changeType === 'INCOME_CHANGE_PERCENT' ? -100 : 0;
        if (
          !PERCENT_PATTERN.test(percentInput) ||
          !Number.isFinite(percent) ||
          percent < minPercent ||
          percent > 500 ||
          (item.changeType === 'CATEGORY_CUT_PERCENT' && percent > 100)
        ) {
          const range =
            item.changeType === 'INCOME_CHANGE_PERCENT'
              ? '-100 to 500'
              : '0 to 100';
          throw new BadRequestException(
            `${at}.percent must be between ${range}`,
          );
        }
        percentText = percent.toFixed(2);
      }

      const monthRequired = [
        'NEW_MONTHLY_EXPENSE',
        'ONE_TIME_PURCHASE',
      ].includes(item.changeType);
      const startMonth =
        item.startMonth === undefined || item.startMonth === null
          ? 1
          : item.startMonth;
      if (
        (monthRequired &&
          (item.startMonth === undefined || item.startMonth === null)) ||
        !Number.isInteger(startMonth) ||
        startMonth < 1 ||
        startMonth > horizonMonths
      ) {
        throw new BadRequestException(
          `${at}.startMonth must be an integer between 1 and ${horizonMonths}`,
        );
      }

      let categoryId = null;
      if (item.changeType === 'CATEGORY_CUT_PERCENT') {
        categoryId = this.optionalText(
          item.categoryId,
          100,
          `${at}.categoryId`,
        );
        if (!categoryId) {
          throw new BadRequestException(`${at}.categoryId is required`);
        }
      }

      const category = this.optionalText(item.category, 100, `${at}.category`);
      const description = this.optionalText(
        item.description,
        255,
        `${at}.description`,
      );
      const effectiveStartMonth = [
        'ADD_EXPENSE',
        'REDUCE_EXPENSE',
        'ADD_INCOME',
      ].includes(item.changeType)
        ? 1
        : startMonth;

      return {
        changeType: item.changeType,
        amount,
        percent,
        startMonth: effectiveStartMonth,
        categoryId,
        forCalc: {
          changeType: item.changeType,
          amount,
          percent,
          startMonth: effectiveStartMonth,
          categoryId,
        },
        forDb: {
          changeType: item.changeType,
          amount: amountText,
          percent: percentText,
          startMonth: effectiveStartMonth,
          categoryId,
          category,
          description,
        },
      };
    });
  }

  async validateCategories(userId, items) {
    const ids = [
      ...new Set(
        items
          .filter((item) => item.changeType === 'CATEGORY_CUT_PERCENT')
          .map((item) => item.categoryId),
      ),
    ];
    if (!ids.length) return;

    const categories = await this.prisma.category.findMany({
      where: {
        id: { in: ids },
        type: 'expense',
        OR: [{ userId }, { userId: null }],
      },
      select: { id: true },
    });
    if (categories.length !== ids.length) {
      throw new BadRequestException(
        'categoryId must be an expense category available to this user',
      );
    }
  }

  presentScenario(row) {
    return {
      id: row.id,
      name: row.name,
      description: row.description,
      horizonMonths: row.horizonMonths,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      items: row.items.map((item) => ({
        id: item.id,
        changeType: item.changeType,
        category: item.category,
        amount: item.amount === null ? null : Number(item.amount.toString()),
        startMonth: item.startMonth,
        percent: item.percent === null ? null : Number(item.percent.toString()),
        categoryId: item.categoryId,
        description: item.description,
      })),
    };
  }
}
