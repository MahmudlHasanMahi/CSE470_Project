import {
  Injectable,
  Dependencies,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const METHODS = ['CASH', 'CARD', 'BANK TRANSFER', 'MOBILE BANKING', 'WALLET'];
const SCHEDULE_TIME_ZONE = 'Asia/Dhaka';
const utcDay = (date) => {
  const value = new Date(date);
  return Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate());
};
const scheduleDay = (date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SCHEDULE_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const part = (type) => Number(parts.find((item) => item.type === type).value);
  return Date.UTC(part('year'), part('month') - 1, part('day'));
};
const isDueOnScheduleDay = (date, now, today) => {
  const paymentDate = new Date(date);
  const paymentDay = utcDay(paymentDate);
  const isDateOnlyMidnight =
    paymentDate.getUTCHours() === 0 &&
    paymentDate.getUTCMinutes() === 0 &&
    paymentDate.getUTCSeconds() === 0 &&
    paymentDate.getUTCMilliseconds() === 0;
  return (
    paymentDay < today ||
    (paymentDay === today && (paymentDate <= now || isDateOnlyMidnight))
  );
};

const anchorDayOf = (rp) => (rp.startDate ? new Date(rp.startDate).getUTCDate() : undefined);

// One readable description used by both the transaction and the ledger rows of a payment
const paymentDescription = (rp) => {
  if (rp.kind === 'SALARY') return `Salary payment to ${rp.recipient}`;
  if (rp.kind === 'DEPARTMENTAL') return `Recurring payment to ${rp.recipient}`;
  return `Recurring payment: ${rp.name}`;
};

@Injectable()
@Dependencies(PrismaService, LedgerService)
export class RecurringPaymentsService {
  constructor(prisma, ledger) {
    this.prisma = prisma;
    this.ledger = ledger;
  }

  // Runs a due-payment check every minute while the backend is up
  onModuleInit() {
    const run = () =>
      this.processDue().catch((e) => console.error('processDue failed', e));
    run();
    this.timer = setInterval(run, 60_000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  // Moves a date forward by "count" days / weeks / months / years
  addInterval(date, frequency, count = 1, anchorDay) {
    const d = new Date(date);
    if (frequency === 'DAILY') d.setUTCDate(d.getUTCDate() + count);
    else if (frequency === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7 * count);
    else if (frequency === 'YEARLY') d.setUTCFullYear(d.getUTCFullYear() + count);
    else {
      // MONTHLY: keep the original day of the month, clamped to short months
      const day = Number.isInteger(anchorDay) ? anchorDay : d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + count);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last));
    }
    return d;
  }

  async create(userId, dto) {
    const amount = Number(dto.amount);
    const frequency = String(dto.frequency || '').toUpperCase();
    const paymentMethod = String(dto.paymentMethod || '').toUpperCase().replace(/_/g, ' ');
    const intervalCount =
      dto.intervalCount === undefined || dto.intervalCount === '' ? 1 : Number(dto.intervalCount);
    const startDate = new Date(dto.startDate);
    const endDate = dto.endDate ? new Date(dto.endDate) : null;

    if (!Number.isFinite(amount) || amount <= 0) throw new BadRequestException('amount must be a positive number');
    if (!FREQUENCIES.includes(frequency)) throw new BadRequestException(`frequency must be one of ${FREQUENCIES.join(', ')}`);
    if (!Number.isInteger(intervalCount) || intervalCount < 1 || intervalCount > 365) {
      throw new BadRequestException('Repeat interval must be a whole number from 1 to 365');
    }
    if (!METHODS.includes(paymentMethod)) throw new BadRequestException(`paymentMethod must be one of ${METHODS.join(', ')}`);
    if (isNaN(startDate.getTime())) throw new BadRequestException('startDate is invalid');
    if (utcDay(startDate) < scheduleDay(new Date())) {
      throw new BadRequestException('Start date cannot be in the past');
    }
    if (endDate && (isNaN(endDate.getTime()) || endDate < startDate)) {
      throw new BadRequestException('endDate must be on or after startDate');
    }

    const reminderDaysBefore =
      dto.reminderDaysBefore === undefined || dto.reminderDaysBefore === ''
        ? 3
        : Number(dto.reminderDaysBefore);
    if (!Number.isInteger(reminderDaysBefore) || reminderDaysBefore < 0 || reminderDaysBefore > 30) {
      throw new BadRequestException('reminderDaysBefore must be a whole number from 0 to 30');
    }

    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        departmentId: true,
        role: { select: { name: true } },
        managedDepartment: { select: { id: true } },
      },
    });
    if (!actor) throw new NotFoundException('User not found');

    const roleName = String(actor.role?.name || '').toLowerCase();
    const isOrgAdmin = ['org_admin', 'organization_admin'].includes(roleName);
    const isManager = ['manager', 'dept_admin', 'department_admin', 'department_manager'].includes(roleName);
    // Employees can only schedule personal payments; managers and admins can choose
    const isPersonal =
      roleName === 'employee' ||
      ((isOrgAdmin || isManager) && String(dto.kind || '').toUpperCase() === 'PERSONAL');

    let kind = 'PERSONAL';
    let name = String(dto.name || '').trim();
    let recipient = String(dto.recipient || '').trim();
    let recipientUserId = null;
    let departmentId = null;
    let categoryId = null;

    if (isPersonal) {
      if (!name) throw new BadRequestException('Service name is required');
      if (dto.recipientUserId || dto.departmentId) {
        throw new ForbiddenException('Personal payments cannot target another person or a department');
      }
      recipient = name;
      if (dto.categoryId) {
        const category = await this.prisma.category.findFirst({
          where: { id: dto.categoryId, type: 'expense', userId: null },
          select: { id: true },
        });
        if (!category) throw new BadRequestException('Choose a valid expense category');
        categoryId = category.id;
      }
    } else if (isOrgAdmin || isManager) {
      kind = String(dto.kind || '').toUpperCase();
      if (!['SALARY', 'DEPARTMENTAL'].includes(kind)) {
        throw new BadRequestException('kind must be SALARY, DEPARTMENTAL or PERSONAL');
      }

      departmentId = isOrgAdmin
        ? String(dto.departmentId || '')
        : actor.managedDepartment?.id || actor.departmentId;
      if (!departmentId) throw new BadRequestException('Department is required');

      const department = await this.prisma.department.findUnique({
        where: { id: departmentId },
        include: {
          wallets: {
            where: { status: 'active' },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 1,
            select: { id: true, status: true },
          },
        },
      });
      if (!department) throw new NotFoundException('Department not found');
      if (!isOrgAdmin && department.managerId !== userId) {
        throw new ForbiddenException('You can only schedule payments for your department');
      }
      if (!department.wallets[0]) {
        throw new BadRequestException('The department needs an active wallet to fund this schedule');
      }

      if (kind === 'SALARY') {
        if (!dto.recipientUserId) throw new BadRequestException('Choose an employee');
        const employee = await this.prisma.user.findFirst({
          where: { id: dto.recipientUserId, status: 'active', departmentId, role: { name: 'employee' } },
          select: { id: true, name: true },
        });
        if (!employee) {
          throw new BadRequestException('Choose an active employee in the selected department');
        }
        recipientUserId = employee.id;
        recipient = employee.name;
      } else if (!recipient) {
        throw new BadRequestException('Vendor or recipient is required');
      }

      if (!dto.categoryId) throw new BadRequestException('An expense category is required');
      const category = await this.prisma.category.findFirst({
        where: { id: dto.categoryId, type: 'expense', userId: null },
        select: { id: true },
      });
      if (!category) throw new BadRequestException('Choose a valid expense category');
      categoryId = category.id;

      if (isManager) {
        name = `${actor.name} to ${recipient}`;
      } else if (!name) {
        throw new BadRequestException('Schedule name is required for organization admins');
      }
    } else {
      throw new ForbiddenException('This role cannot create recurring payments');
    }

    return this.prisma.$transaction(async (tx) => {
      const recurringPayment = await tx.recurringPayment.create({
        data: {
          userId,
          recipientUserId,
          departmentId,
          categoryId,
          kind,
          name,
          recipient,
          amount,
          frequency,
          intervalCount,
          paymentMethod,
          startDate,
          nextDueDate: startDate,
          endDate,
          autoPay: dto.autoPay !== false,
          reminderDaysBefore,
        },
      });

      const now = new Date();
      if (
        recurringPayment.autoPay &&
        isDueOnScheduleDay(recurringPayment.nextDueDate, now, scheduleDay(now))
      ) {
        await this.processDue(userId, recurringPayment.id, tx);
        return tx.recurringPayment.findUnique({ where: { id: recurringPayment.id } });
      }
      return recurringPayment;
    });
  }

  async list(userId) {
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: { select: { name: true } },
        departmentId: true,
        managedDepartment: { select: { id: true } },
      },
    });
    if (!actor) throw new NotFoundException('User not found');

    const roleName = String(actor.role?.name || '').toLowerCase();
    const isOrgAdmin = ['org_admin', 'organization_admin'].includes(roleName);
    const isManager = ['manager', 'dept_admin', 'department_admin', 'department_manager'].includes(roleName);
    const departmentId = actor.managedDepartment?.id || actor.departmentId;
    const where = isOrgAdmin
      ? {}
      : isManager && departmentId
        ? { OR: [{ userId }, { departmentId }] }
        : { userId };

    return this.prisma.recurringPayment.findMany({
      where,
      orderBy: { nextDueDate: 'asc' },
      include: {
        user: { select: { id: true, name: true } },
        recipientUser: { select: { id: true, name: true } },
        department: { select: { id: true, name: true } },
        category: { select: { id: true, name: true } },
      },
    });
  }

  async findManageable(userId, id) {
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: { select: { name: true } },
        departmentId: true,
        managedDepartment: { select: { id: true } },
      },
    });
    if (!actor) throw new NotFoundException('User not found');
    const roleName = String(actor.role?.name || '').toLowerCase();
    const isOrgAdmin = ['org_admin', 'organization_admin'].includes(roleName);
    const isManager = ['manager', 'dept_admin', 'department_admin', 'department_manager'].includes(roleName);
    const departmentId = actor.managedDepartment?.id || actor.departmentId;

    const recurringPayment = await this.prisma.recurringPayment.findFirst({
      where: {
        id,
        OR: [
          { userId },
          ...(isOrgAdmin ? [{}] : []),
          ...(isManager && departmentId ? [{ departmentId }] : []),
        ],
      },
    });
    if (!recurringPayment) throw new NotFoundException('Recurring payment not found');
    return recurringPayment;
  }

  async setStatus(userId, id, status) {
    if (!['ACTIVE', 'PAUSED', 'CANCELLED'].includes(status)) throw new BadRequestException('invalid status');
    const rp = await this.findManageable(userId, id);
    if (
      rp.status === 'CANCELLED' ||
      (rp.status === 'COMPLETED' && status !== 'CANCELLED')
    ) {
      throw new BadRequestException(`Already ${rp.status}`);
    }
    if (status !== 'ACTIVE') {
      const [updated] = await this.prisma.$transaction([
        this.prisma.recurringPayment.update({ where: { id }, data: { status } }),
        this.prisma.paymentNotification.updateMany({
          where: { recurringPaymentId: id, isRead: false },
          data: { isRead: true },
        }),
      ]);
      return updated;
    }
    const data = { status };
    if (status === 'ACTIVE' && rp.status === 'PAUSED') {
      // Don't charge for periods that passed while the schedule was paused
      const today = new Date(scheduleDay(new Date()));
      let next = rp.nextDueDate;
      while (next < today) {
        next = this.addInterval(next, rp.frequency, rp.intervalCount, anchorDayOf(rp));
      }
      data.nextDueDate = next;
      if (rp.endDate && utcDay(next) > utcDay(rp.endDate)) data.status = 'COMPLETED';
    }
    return this.prisma.recurringPayment.update({ where: { id }, data });
  }

  addMonths(date, months) {
    const result = new Date(date);
    const day = result.getUTCDate();
    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
    result.setUTCDate(Math.min(day, lastDay));
    return result;
  }

  async continueRecurring(userId, id, duration) {
    const rp = await this.findManageable(userId, id);
    if (rp.status === 'CANCELLED') throw new BadRequestException('Cancelled schedules cannot be continued');
    const now = new Date();
    const status = rp.status === 'COMPLETED' ? 'ACTIVE' : rp.status;
    const extensionBase = rp.endDate && rp.endDate > now ? rp.endDate : now;
    const endDate = duration === 'INDEFINITE'
      ? null
      : this.addMonths(extensionBase, Number(duration));
    if (duration !== 'INDEFINITE' && ![1, 12].includes(Number(duration))) {
      throw new BadRequestException('duration must be 1, 12, or INDEFINITE');
    }
    const nextDueDate = rp.status === 'COMPLETED' && rp.nextDueDate <= now
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
      : rp.nextDueDate;
    const data = { endDate, status };
    if (nextDueDate !== rp.nextDueDate) data.nextDueDate = nextDueDate;
    const [updated] = await this.prisma.$transaction([
      this.prisma.recurringPayment.update({
        where: { id },
        data,
      }),
      this.prisma.paymentNotification.updateMany({
        where: { recurringPaymentId: id, isRead: false },
        data: { isRead: true },
      }),
    ]);
    return updated;
  }

  // Manual-pay schedules: the user confirms, we record it and move the due date forward
  async payNow(userId, id) {
    const rp = await this.findManageable(userId, id);
    if (rp.status !== 'ACTIVE') throw new BadRequestException('Only active schedules can be paid');
    const result = await this.processDue(undefined, id, undefined, true);
    if (!result.processed) throw new BadRequestException('Nothing is due yet for this schedule');
    return result;
  }

  async findActivePersonalWallet(db, userId) {
    return db.wallet.findFirst({
      where: {
        userId,
        type: 'Personal',
        departmentId: null,
        status: 'active',
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  // Posts a ledger entry for every auto-pay payment that is due, then moves nextDueDate forward
  async processDue(userId, recurringPaymentId, transactionClient, includeManual = false) {
    const now = new Date();
    const today = scheduleDay(now);
    const dueThrough = new Date(today + 24 * 60 * 60 * 1000 - 1);
    const db = transactionClient || this.prisma;
    const due = await db.recurringPayment.findMany({
      where: {
        status: 'ACTIVE',
        ...(includeManual ? {} : { autoPay: true }),
        nextDueDate: { lte: dueThrough },
        ...(userId ? { userId } : {}),
        ...(recurringPaymentId ? { id: recurringPaymentId } : {}),
      },
      include: { user: { select: { name: true } } },
    });
    let processed = 0;

    for (const rp of due) {
      let next = rp.nextDueDate;
      // Catch up if the app was offline for several periods
      while (
        isDueOnScheduleDay(next, now, today) &&
        (!rp.endDate || utcDay(next) <= utcDay(rp.endDate))
      ) {
        const dueAt = next;
        next = this.addInterval(next, rp.frequency, rp.intervalCount, anchorDayOf(rp));
        const finished =
          rp.endDate &&
          utcDay(next) > utcDay(rp.endDate) &&
          utcDay(rp.endDate) < today;
        const reference = `REC-${rp.id}-${dueAt.toISOString().slice(0, 10)}`;

        const processOccurrence = async (tx) => {
          const existing = await tx.txn.findUnique({ where: { reference } });
          if (!existing) {
            if (rp.departmentId) {
              const department = await tx.department.findUnique({
                where: { id: rp.departmentId },
                include: {
                  wallets: {
                    where: { status: 'active' },
                    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                    take: 1,
                  },
                },
              });
              const departmentWallet = department?.wallets[0];
              if (!departmentWallet) {
                throw new BadRequestException('Department wallet is missing or inactive');
              }

              const employeeWallet = rp.recipientUserId
                ? await this.findActivePersonalWallet(tx, rp.recipientUserId)
                : null;
              if (rp.kind === 'SALARY' && !employeeWallet) {
                throw new BadRequestException('Recipient needs an active wallet to receive salary payments');
              }
              if (employeeWallet && employeeWallet.status !== 'active') {
                throw new BadRequestException('Recipient wallet is inactive');
              }

              const debit = await tx.wallet.updateMany({
                where: {
                  id: departmentWallet.id,
                  status: 'active',
                  balance: { gte: rp.amount },
                },
                data: { balance: { decrement: rp.amount } },
              });
              if (!debit.count) {
                throw new BadRequestException('Insufficient department wallet balance');
              }

              if (employeeWallet) {
                await tx.wallet.update({
                  where: { id: employeeWallet.id },
                  data: { balance: { increment: rp.amount } },
                });
              }
              await tx.txn.create({
                data: {
                  reference,
                  type: employeeWallet ? 'transfer' : 'expense',
                  categoryId: rp.categoryId,
                  amount: rp.amount,
                  status: 'posted',
                  paymentMethod: rp.paymentMethod.replace(/ /g, '_'),
                  sourceWalletId: departmentWallet.id,
                  destinationWalletId: employeeWallet?.id || null,
                  description: paymentDescription(rp),
                  createdBy: rp.userId,
                  recurringPaymentId: rp.id,
                  occurredAt: dueAt,
                },
              });
            } else {
              const personalWallet = await this.findActivePersonalWallet(tx, rp.userId);
              if (!personalWallet) {
                throw new BadRequestException('An active personal wallet is required for auto-pay');
              }
              const debit = await tx.wallet.updateMany({
                where: {
                  id: personalWallet.id,
                  status: 'active',
                  balance: { gte: rp.amount },
                },
                data: { balance: { decrement: rp.amount } },
              });
              if (!debit.count) {
                throw new BadRequestException('Insufficient personal wallet balance');
              }
              await tx.txn.create({
                data: {
                  reference,
                  type: 'expense',
                  categoryId: rp.categoryId,
                  amount: rp.amount,
                  status: 'posted',
                  paymentMethod: rp.paymentMethod.replace(/ /g, '_'),
                  sourceWalletId: personalWallet.id,
                  description: paymentDescription(rp),
                  createdBy: rp.userId,
                  recurringPaymentId: rp.id,
                  occurredAt: dueAt,
                },
              });
            }
          }

          await tx.ledgerEntry.upsert({
            where: { userId_reference: { userId: rp.userId, reference } },
            update: {},
            create: {
              userId: rp.userId,
              reference,
              direction: 'OUT',
              amount: rp.amount,
              paymentMethod: rp.paymentMethod,
              status: 'COMPLETED',
              description: paymentDescription(rp),
              source: 'RECURRING',
              occurredAt: dueAt,
              recurringPaymentId: rp.id,
              categoryId: rp.categoryId,
            },
          });

          if (rp.recipientUserId) {
            await tx.ledgerEntry.upsert({
              where: {
                userId_reference: {
                  userId: rp.recipientUserId,
                  reference,
                },
              },
              update: {},
              create: {
                userId: rp.recipientUserId,
                reference,
                direction: 'IN',
                amount: rp.amount,
                paymentMethod: rp.paymentMethod,
                status: 'COMPLETED',
                description: `Salary from ${rp.user.name}`,
                source: 'RECURRING',
                occurredAt: dueAt,
                recurringPaymentId: rp.id,
                categoryId: rp.categoryId,
              },
            });
          }

          await tx.paymentNotification.updateMany({
            where: {
              recurringPaymentId: rp.id,
              type: { in: ['UPCOMING', 'OVERDUE'] },
              dueDate: dueAt,
              isRead: false,
            },
            data: { isRead: true },
          });

          const moved = await tx.recurringPayment.updateMany({
            where: { id: rp.id, status: 'ACTIVE', nextDueDate: dueAt },
            data: {
              nextDueDate: next,
              status: finished ? 'COMPLETED' : 'ACTIVE',
            },
          });
          if (!moved.count) {
            throw new BadRequestException('Recurring schedule changed while processing payment');
          }
        };
        try {
          if (transactionClient) {
            await processOccurrence(transactionClient);
          } else {
            await this.prisma.$transaction(processOccurrence);
          }
          processed++;
        } catch (error) {
          // Inside create() or a manual "pay now", show the real error to the user
          if (transactionClient || includeManual) throw error;
          // Background run: log it and move on so one failing schedule never blocks the others
          console.error(`Auto-pay failed for schedule ${rp.id}: ${error.message}`);
          break;
        }
      }
    }

    const startOfToday = new Date(today);
    await db.recurringPayment.updateMany({
      where: {
        status: 'ACTIVE',
        endDate: { lt: startOfToday },
        ...(recurringPaymentId
          ? { id: recurringPaymentId }
          : userId
            ? { userId }
            : {}),
      },
      data: { status: 'COMPLETED' },
    });
    return { processed };
  }
}