import {
  Injectable,
  Dependencies,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { IncomeExpenseService } from '../transactions/income-expense.service';
import { dhakaToday, parseDateKey } from '../lib/dhaka-time';
import { ZERO, dec, money, parsePositiveAmount } from '../lib/money';

const STATUSES = ['active', 'completed', 'cancelled'];
const MAX_NAME = 100;
const MAX_TEXT = 500;

// A goal's allocations stop earmarking money once the goal is cancelled.
const EARMARKING = { status: { not: 'cancelled' } };

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const dateKeyOf = (d) => (d ? d.toISOString().slice(0, 10) : null); // @db.Date -> "YYYY-MM-DD"

@Injectable()
@Dependencies(PrismaService, IncomeExpenseService)
export class SavingsGoalsService {
  constructor(prisma, incomeExpense) {
    this.prisma = prisma;
    this.incomeExpense = incomeExpense;
  }

  /* ───────── balances ───────── */

  // Unallocated = recorded net funds - allocations on goals that are not cancelled.
  async getBalances(userId, client = this.prisma) {
    const { income, expenses, net } = await this.incomeExpense.getRecordedNetFunds(userId, client);
    const agg = await client.fundAllocation.aggregate({
      where: { userId, goal: EARMARKING },
      _sum: { amount: true },
    });
    const allocated = dec(agg._sum.amount);
    return { income, expenses, net, allocated, unallocated: net.sub(allocated) };
  }

  serializeBalances(b) {
    return {
      recordedIncome: money(b.income),
      recordedExpenses: money(b.expenses),
      recordedNetFunds: money(b.net),
      totalAllocated: money(b.allocated),
      unallocated: money(b.unallocated),
      // Spending after allocating can push this below zero; the UI warns about it.
      overAllocated: b.unallocated.lt(0),
    };
  }

  async allocatedByGoal(userId, goalIds, client = this.prisma) {
    if (!goalIds.length) return new Map();
    const rows = await client.fundAllocation.groupBy({
      by: ['goalId'],
      where: { userId, goalId: { in: goalIds } },
      _sum: { amount: true },
    });
    return new Map(rows.map((r) => [r.goalId, dec(r._sum.amount)]));
  }

  serializeGoal(goal, allocatedDec = ZERO) {
    const target = dec(goal.targetAmount);
    const allocated = allocatedDec;
    const remaining = target.sub(allocated);
    const progressPct = target.gt(0)
      ? Math.min(100, Number(allocated.div(target).mul(100).toFixed(1)))
      : 0;

    // How much to set aside each month to reach the target on time.
    let monthlyNeeded = null;
    const targetDate = dateKeyOf(goal.targetDate);
    if (targetDate && remaining.gt(0) && goal.status === 'active') {
      const today = dhakaToday();
      const [ty, tm] = targetDate.split('-').map(Number);
      const [cy, cm] = today.split('-').map(Number);
      const months = Math.max(1, (ty - cy) * 12 + (tm - cm) + 1);
      monthlyNeeded = money(remaining.div(months).toDecimalPlaces(2, Prisma.Decimal.ROUND_UP));
    }

    return {
      id: goal.id,
      name: goal.name,
      description: goal.description ?? '',
      status: goal.status,
      targetAmount: money(target),
      targetDate,
      allocated: money(allocated),
      remaining: money(remaining.lt(0) ? ZERO : remaining),
      progressPct,
      reached: allocated.gte(target),
      monthlyNeeded,
      createdAt: goal.createdAt,
      updatedAt: goal.updatedAt,
    };
  }

  serializeAllocation(a) {
    const amount = dec(a.amount);
    return {
      id: a.id,
      goalId: a.goalId,
      kind: amount.gte(0) ? 'allocate' : 'deallocate',
      amount: money(amount.abs()),
      signedAmount: money(amount),
      note: a.note ?? '',
      createdAt: a.createdAt,
    };
  }

  /* ───────── validation ───────── */

  parseName(value) {
    const name = String(value ?? '').trim();
    if (!name) throw new BadRequestException('name is required');
    if (name.length > MAX_NAME) throw new BadRequestException(`name must be ${MAX_NAME} characters or fewer`);
    return name;
  }

  parseText(value, field) {
    const text = String(value ?? '').trim();
    if (text.length > MAX_TEXT) throw new BadRequestException(`${field} must be ${MAX_TEXT} characters or fewer`);
    return text || null;
  }

  // Optional target date; when given it must be today or later.
  parseTargetDate(value) {
    if (value === undefined || value === null || value === '') return null;
    const { y, m, d } = parseDateKey(value, 'targetDate');
    if (value < dhakaToday()) throw new BadRequestException('targetDate cannot be in the past');
    return new Date(Date.UTC(y, m - 1, d));
  }

  async findOwnGoal(userId, id, client = this.prisma) {
    const goal = await client.savingsGoal.findFirst({ where: { id: String(id), userId } });
    if (!goal) throw new NotFoundException('Savings goal not found');
    return goal;
  }

  // Allocation checks read balances and then write, so they run in a
  // serializable transaction; Postgres aborts one of two racing requests.
  async serializable(fn) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.prisma.$transaction(fn, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (err) {
        if (err?.code === 'P2034' && attempt < 3) continue;
        if (err?.code === 'P2034') {
          throw new ConflictException('Balances changed while saving; please try again');
        }
        throw err;
      }
    }
  }

  /* ───────── CRUD ───────── */

  async list(userId) {
    const [goals, balances] = await Promise.all([
      this.prisma.savingsGoal.findMany({
        where: { userId },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      }),
      this.getBalances(userId),
    ]);
    const sums = await this.allocatedByGoal(userId, goals.map((g) => g.id));
    return {
      summary: this.serializeBalances(balances),
      goals: goals.map((g) => this.serializeGoal(g, sums.get(g.id) ?? ZERO)),
    };
  }

  async get(userId, id) {
    const goal = await this.findOwnGoal(userId, id);
    const [sums, allocations] = await Promise.all([
      this.allocatedByGoal(userId, [goal.id]),
      this.prisma.fundAllocation.findMany({
        where: { goalId: goal.id, userId },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
    ]);
    return {
      ...this.serializeGoal(goal, sums.get(goal.id) ?? ZERO),
      allocations: allocations.map((a) => this.serializeAllocation(a)),
    };
  }

  async listAllocations(userId, id) {
    const goal = await this.findOwnGoal(userId, id);
    const rows = await this.prisma.fundAllocation.findMany({
      where: { goalId: goal.id, userId },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((a) => this.serializeAllocation(a));
  }

  async create(userId, body = {}) {
    const goal = await this.prisma.savingsGoal.create({
      data: {
        userId,
        name: this.parseName(body.name),
        targetAmount: parsePositiveAmount(body.targetAmount, 'targetAmount'),
        targetDate: this.parseTargetDate(body.targetDate),
        description: this.parseText(body.description, 'description'),
      },
    });
    return this.serializeGoal(goal, ZERO);
  }

  async update(userId, id, body = {}) {
    return this.serializable(async (tx) => {
      const goal = await this.findOwnGoal(userId, id, tx);
      const data = {};

      if (has(body, 'name')) data.name = this.parseName(body.name);
      if (has(body, 'description')) data.description = this.parseText(body.description, 'description');
      if (has(body, 'targetAmount')) data.targetAmount = parsePositiveAmount(body.targetAmount, 'targetAmount');
      if (has(body, 'targetDate')) {
        // Keeping an existing (possibly past) date is fine; only new dates are checked.
        const same = body.targetDate && body.targetDate === dateKeyOf(goal.targetDate);
        data.targetDate = same ? goal.targetDate : this.parseTargetDate(body.targetDate);
      }

      if (has(body, 'status')) {
        if (!STATUSES.includes(body.status)) {
          throw new BadRequestException(`status must be one of: ${STATUSES.join(', ')}`);
        }
        // Re-opening a cancelled goal earmarks its money again, so it must fit.
        if (goal.status === 'cancelled' && body.status !== 'cancelled') {
          const sums = await this.allocatedByGoal(userId, [goal.id], tx);
          const goalAllocated = sums.get(goal.id) ?? ZERO;
          const { unallocated } = await this.getBalances(userId, tx);
          if (goalAllocated.gt(unallocated)) {
            throw new BadRequestException(
              `This goal still holds ৳${money(goalAllocated)} but only ৳${money(unallocated)} is unallocated. Deallocate first or record more income.`,
            );
          }
        }
        data.status = body.status;
      }

      const updated = await tx.savingsGoal.update({ where: { id: goal.id }, data });
      const sums = await this.allocatedByGoal(userId, [goal.id], tx);
      return this.serializeGoal(updated, sums.get(goal.id) ?? ZERO);
    });
  }

  // Deleting a goal deletes its allocations too, which releases the earmarked
  // money back to "unallocated". No real balance changes.
  async remove(userId, id) {
    const goal = await this.findOwnGoal(userId, id);
    await this.prisma.savingsGoal.delete({ where: { id: goal.id } });
    return { deleted: true, id: goal.id };
  }

  /* ───────── allocate / deallocate ───────── */

  async allocate(userId, id, body = {}) {
    const amount = parsePositiveAmount(body.amount);
    const note = this.parseText(body.note, 'note');

    return this.serializable(async (tx) => {
      const goal = await this.findOwnGoal(userId, id, tx);
      if (goal.status !== 'active') {
        throw new BadRequestException('Only active goals can receive allocations');
      }

      const { unallocated } = await this.getBalances(userId, tx);
      if (amount.gt(unallocated)) {
        const free = unallocated.lt(0) ? ZERO : unallocated;
        throw new BadRequestException(
          `Only ৳${money(free)} is unallocated. Record more income before allocating more.`,
        );
      }

      const sums = await this.allocatedByGoal(userId, [goal.id], tx);
      const goalAllocated = sums.get(goal.id) ?? ZERO;
      const room = dec(goal.targetAmount).sub(goalAllocated);
      if (amount.gt(room)) {
        throw new BadRequestException(
          room.gt(0)
            ? `This goal needs only ৳${money(room)} more to reach its target`
            : 'This goal has already reached its target',
        );
      }

      const allocation = await tx.fundAllocation.create({
        data: { goalId: goal.id, userId, amount, note },
      });
      return {
        allocation: this.serializeAllocation(allocation),
        goal: this.serializeGoal(goal, goalAllocated.add(amount)),
        summary: this.serializeBalances(await this.getBalances(userId, tx)),
      };
    });
  }

  async deallocate(userId, id, body = {}) {
    const amount = parsePositiveAmount(body.amount);
    const note = this.parseText(body.note, 'note');

    return this.serializable(async (tx) => {
      const goal = await this.findOwnGoal(userId, id, tx);
      if (goal.status === 'cancelled') {
        throw new BadRequestException('A cancelled goal no longer holds any earmarked money');
      }

      const sums = await this.allocatedByGoal(userId, [goal.id], tx);
      const goalAllocated = sums.get(goal.id) ?? ZERO;
      if (amount.gt(goalAllocated)) {
        throw new BadRequestException(
          `You can deallocate at most ৳${money(goalAllocated)} from this goal`,
        );
      }

      const allocation = await tx.fundAllocation.create({
        data: { goalId: goal.id, userId, amount: amount.neg(), note },
      });
      return {
        allocation: this.serializeAllocation(allocation),
        goal: this.serializeGoal(goal, goalAllocated.sub(amount)),
        summary: this.serializeBalances(await this.getBalances(userId, tx)),
      };
    });
  }
}
