import {
  Injectable,
  Dependencies,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import {
  equalShares,
  fromPaisa,
  netBalanceForPair,
  parsePaisa,
  toPaisa,
} from './shared-expenses.calculator';

const decimalFromPaisa = (paisa) => new Prisma.Decimal(paisa).div(100);
const money = (value) => fromPaisa(toPaisa(value));

@Injectable()
@Dependencies(PrismaService, TransactionsService)
export class SharedExpensesService {
  constructor(prisma, transactionsService) {
    this.prisma = prisma;
    this.transactionsService = transactionsService;
  }

  async findPeople(userId, search) {
    const users = await this.prisma.user.findMany({
      where: {
        id: { not: userId },
        status: 'active',
        ...(search
          ? { name: { contains: String(search).trim(), mode: 'insensitive' } }
          : {}),
      },
      orderBy: { name: 'asc' },
      take: 20,
      select: {
        id: true,
        name: true,
        department: { select: { name: true } },
      },
    });

    return users.map((user) => ({
      id: user.id,
      name: user.name,
      department: user.department?.name ?? null,
    }));
  }

  async createSharedExpense(userId, body) {
    const title = String(body.title || '').trim();
    if (!title) throw new BadRequestException('title is required');

    const totalPaisa = this.requirePaisa(body.totalAmount, 'totalAmount');
    if (totalPaisa <= 0)
      throw new BadRequestException('totalAmount must be greater than 0');
    if (
      body.walletId != null &&
      typeof body.walletId !== 'string'
    ) {
      throw new BadRequestException('walletId must be a string');
    }
    const walletId = body.walletId?.trim() || null;

    if (!Array.isArray(body.participantIds) || body.participantIds.length < 1)
      throw new BadRequestException('At least one participant is required');
    const participantIds = body.participantIds;
    if (
      participantIds.some((id) => typeof id !== 'string' || !id) ||
      new Set(participantIds).size !== participantIds.length ||
      participantIds.includes(userId)
    ) {
      throw new BadRequestException(
        'Participants must be distinct active users other than you',
      );
    }

    const participants = await this.prisma.user.findMany({
      where: { id: { in: participantIds }, status: 'active' },
      select: { id: true },
    });
    if (participants.length !== participantIds.length)
      throw new BadRequestException('Every participant must be an active user');

    let shares;
    if (body.splitMethod === 'equal') {
      shares = equalShares(totalPaisa, [userId, ...participantIds]);
    } else if (body.splitMethod === 'custom') {
      if (
        !body.customAmounts ||
        typeof body.customAmounts !== 'object' ||
        Array.isArray(body.customAmounts)
      ) {
        throw new BadRequestException(
          'customAmounts must map each user id, including yours, to an amount',
        );
      }

      const userIds = [userId, ...participantIds];
      const amountIds = Object.keys(body.customAmounts);
      if (
        amountIds.length !== userIds.length ||
        userIds.some((id) => !Object.hasOwn(body.customAmounts, id))
      ) {
        throw new BadRequestException(
          'customAmounts must include exactly the payer and all participants',
        );
      }

      shares = Object.fromEntries(
        userIds.map((id) => [
          id,
          this.requirePaisa(body.customAmounts[id], `customAmounts.${id}`),
        ]),
      );
      if (
        Object.values(shares).reduce((sum, amount) => sum + amount, 0) !==
        totalPaisa
      ) {
        throw new BadRequestException(
          'Custom amounts must sum exactly to totalAmount',
        );
      }
    } else {
      throw new BadRequestException('splitMethod must be equal or custom');
    }

    const expenseDate = new Date(body.expenseDate);
    if (!body.expenseDate || Number.isNaN(expenseDate.getTime())) {
      throw new BadRequestException('expenseDate must be a valid date');
    }

    const expense = await this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.findFirst({
        where: {
          userId,
          departmentId: null,
          status: 'active',
          ...(walletId ? { id: walletId } : {}),
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      });
      if (!wallet)
        throw new BadRequestException(
          'An active personal wallet is required',
        );

      const amount = decimalFromPaisa(totalPaisa);
      const debit = await tx.wallet.updateMany({
        where: {
          id: wallet.id,
          userId,
          status: 'active',
          balance: { gte: amount },
        },
        data: { balance: { decrement: amount } },
      });
      if (!debit.count)
        throw new BadRequestException('Insufficient wallet balance');

      await tx.txn.create({
        data: {
          reference: `TX-${randomUUID()}`,
          type: 'expense',
          amount,
          status: 'posted',
          paymentMethod: 'WALLET',
          sourceWalletId: wallet.id,
          description: title,
          createdBy: userId,
          occurredAt: expenseDate,
        },
      });

      const created = await tx.sharedExpense.create({
        data: {
          paidById: userId,
          title,
          totalAmount: decimalFromPaisa(totalPaisa),
          splitMethod: body.splitMethod,
          expenseDate,
          note: body.note ? String(body.note) : null,
        },
      });

      const entries = participantIds.map((id) => ({
        creditorId: userId,
        debtorId: id,
        amount: decimalFromPaisa(shares[id]),
        kind: 'shared_expense',
        sharedExpenseId: created.id,
        description: title,
        createdBy: userId,
      }));
      if (entries.length) await tx.iouEntry.createMany({ data: entries });

      return tx.sharedExpense.findUnique({
        where: { id: created.id },
        include: {
          paidBy: { select: { id: true, name: true } },
          entries: {
            include: { debtor: { select: { id: true, name: true } } },
            orderBy: { debtor: { name: 'asc' } },
          },
        },
      });
    });
    return this.presentExpense(expense, shares);
  }

  async listSharedExpenses(userId) {
    const expenses = await this.prisma.sharedExpense.findMany({
      where: {
        OR: [{ paidById: userId }, { entries: { some: { debtorId: userId } } }],
      },
      include: {
        paidBy: { select: { id: true, name: true } },
        entries: {
          include: { debtor: { select: { id: true, name: true } } },
          orderBy: { debtor: { name: 'asc' } },
        },
      },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
    });
    return expenses.map((expense) => this.presentExpense(expense));
  }

  async getSharedExpense(userId, expenseId) {
    const expense = await this.prisma.sharedExpense.findFirst({
      where: {
        id: expenseId,
        OR: [{ paidById: userId }, { entries: { some: { debtorId: userId } } }],
      },
      include: {
        paidBy: { select: { id: true, name: true } },
        entries: {
          include: { debtor: { select: { id: true, name: true } } },
          orderBy: { debtor: { name: 'asc' } },
        },
      },
    });
    if (!expense) throw new NotFoundException('Shared expense not found');
    return this.presentExpense(expense);
  }

  async createIou(userId, body) {
    const counterpartyId = body.counterpartyId;
    if (!counterpartyId || counterpartyId === userId)
      throw new BadRequestException('counterpartyId must be another user');
    const amountPaisa = this.requirePaisa(body.amount, 'amount');
    if (amountPaisa <= 0)
      throw new BadRequestException('amount must be greater than 0');
    if (!['they_owe_me', 'i_owe_them'].includes(body.direction))
      throw new BadRequestException(
        'direction must be they_owe_me or i_owe_them',
      );

    const counterparty = await this.prisma.user.findFirst({
      where: { id: counterpartyId, status: 'active' },
      select: { id: true },
    });
    if (!counterparty) throw new NotFoundException('User not found');

    const creditorId =
      body.direction === 'they_owe_me' ? userId : counterpartyId;
    const debtorId = body.direction === 'they_owe_me' ? counterpartyId : userId;
    const entry = await this.prisma.iouEntry.create({
      data: {
        creditorId,
        debtorId,
        amount: decimalFromPaisa(amountPaisa),
        kind: 'iou',
        description: body.description ? String(body.description) : null,
        createdBy: userId,
      },
    });
    return { ...entry, amount: money(entry.amount) };
  }

  async cancelIou(userId, entryId) {
    const result = await this.prisma.iouEntry.updateMany({
      where: {
        id: entryId,
        createdBy: userId,
        kind: 'iou',
        status: 'open',
      },
      data: { status: 'cancelled' },
    });
    if (!result.count) throw new NotFoundException('Open IOU not found');
    return { id: entryId, status: 'cancelled' };
  }

  async getBalances(userId) {
    const [entries, settlements] = await Promise.all([
      this.prisma.iouEntry.findMany({
        where: {
          status: 'open',
          OR: [{ creditorId: userId }, { debtorId: userId }],
        },
      }),
      this.prisma.iouSettlement.findMany({
        where: {
          OR: [{ fromUserId: userId }, { toUserId: userId }],
        },
      }),
    ]);

    const counterpartIds = new Set();
    for (const entry of entries) {
      counterpartIds.add(
        entry.creditorId === userId ? entry.debtorId : entry.creditorId,
      );
    }
    for (const settlement of settlements) {
      counterpartIds.add(
        settlement.fromUserId === userId
          ? settlement.toUserId
          : settlement.fromUserId,
      );
    }
    if (counterpartIds.size === 0)
      return { balances: [], youOwe: 0, owedToYou: 0 };

    const users = await this.prisma.user.findMany({
      where: { id: { in: [...counterpartIds] } },
      select: { id: true, name: true },
    });
    let youOwePaisa = 0;
    let owedToYouPaisa = 0;
    const balances = users
      .map((user) => {
        const netPaisa = netBalanceForPair({
          entries,
          settlements,
          aId: userId,
          bId: user.id,
        });
        if (netPaisa < 0) youOwePaisa += -netPaisa;
        if (netPaisa > 0) owedToYouPaisa += netPaisa;
        return {
          userId: user.id,
          name: user.name,
          netBalance: fromPaisa(netPaisa),
          direction:
            netPaisa > 0
              ? 'they_owe_you'
              : netPaisa < 0
                ? 'you_owe_them'
                : 'settled',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      balances,
      youOwe: fromPaisa(youOwePaisa),
      owedToYou: fromPaisa(owedToYouPaisa),
    };
  }

  async getBalanceDetails(userId, counterpartyId) {
    if (userId === counterpartyId)
      throw new BadRequestException('counterparty must be another user');
    const [entries, settlements] = await Promise.all([
      this.prisma.iouEntry.findMany({
        where: {
          OR: [
            { creditorId: userId, debtorId: counterpartyId },
            { creditorId: counterpartyId, debtorId: userId },
          ],
        },
        include: {
          creator: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.iouSettlement.findMany({
        where: {
          OR: [
            { fromUserId: userId, toUserId: counterpartyId },
            { fromUserId: counterpartyId, toUserId: userId },
          ],
        },
        include: {
          txn: { select: { id: true, reference: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    if (!entries.length && !settlements.length)
      throw new NotFoundException('Balance record not found');

    const [you, counterparty] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, name: true },
      }),
      this.prisma.user.findUnique({
        where: { id: counterpartyId },
        select: { id: true, name: true },
      }),
    ]);
    const netPaisa = netBalanceForPair({
      entries,
      settlements,
      aId: userId,
      bId: counterpartyId,
    });
    return {
      you,
      counterparty,
      netBalance: fromPaisa(netPaisa),
      direction:
        netPaisa > 0
          ? 'they_owe_you'
          : netPaisa < 0
            ? 'you_owe_them'
            : 'settled',
      entries: entries.map((entry) => ({
        ...entry,
        amount: money(entry.amount),
      })),
      settlements: settlements.map((settlement) => ({
        ...settlement,
        amount: money(settlement.amount),
      })),
    };
  }

  async settleBalance(userId, counterpartyId, body) {
    if (userId === counterpartyId)
      throw new BadRequestException('counterparty must be another user');
    if (!['wallet', 'manual'].includes(body.method))
      throw new BadRequestException('method must be wallet or manual');
    const amountPaisa = this.requirePaisa(body.amount, 'amount');
    if (amountPaisa <= 0)
      throw new BadRequestException('amount must be greater than 0');
    const amount = decimalFromPaisa(amountPaisa);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const [entries, settlements] = await Promise.all([
            tx.iouEntry.findMany({
              where: {
                status: 'open',
                OR: [
                  { creditorId: userId, debtorId: counterpartyId },
                  { creditorId: counterpartyId, debtorId: userId },
                ],
              },
            }),
            tx.iouSettlement.findMany({
              where: {
                OR: [
                  { fromUserId: userId, toUserId: counterpartyId },
                  { fromUserId: counterpartyId, toUserId: userId },
                ],
              },
            }),
          ]);
          if (!entries.length && !settlements.length)
            throw new NotFoundException('Balance record not found');
          const netPaisa = netBalanceForPair({
            entries,
            settlements,
            aId: userId,
            bId: counterpartyId,
          });
          if (netPaisa === 0)
            throw new BadRequestException(
              'There is no outstanding balance to settle',
            );
          const callerIsDebtor = netPaisa < 0;
          if (body.method === 'wallet' && !callerIsDebtor)
            throw new BadRequestException(
              'Only the debtor can make a wallet settlement',
            );
          const owedPaisa = Math.abs(netPaisa);
          if (amountPaisa > owedPaisa)
            throw new BadRequestException(
              'Amount exceeds the outstanding balance',
            );

          const fromUserId = callerIsDebtor ? userId : counterpartyId;
          const toUserId = callerIsDebtor ? counterpartyId : userId;
          const personalWallet = (ownerId, walletId) =>
            tx.wallet.findFirst({
              where: {
                userId: ownerId,
                departmentId: null,
                status: 'active',
                ...(walletId ? { id: walletId } : {}),
              },
              orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            });
          const callerWalletId = body.walletId || undefined;
          const [payerWallet, recipientWallet] = await Promise.all([
            personalWallet(
              fromUserId,
              fromUserId === userId ? callerWalletId : undefined,
            ),
            personalWallet(
              toUserId,
              toUserId === userId ? callerWalletId : undefined,
            ),
          ]);
          if (!payerWallet || !recipientWallet)
            throw new BadRequestException(
              'Both users must have an active personal wallet to settle',
            );

          const violations =
            await this.transactionsService.findLimitViolations(
              fromUserId,
              payerWallet.id,
              amount,
              tx,
            );
          if (violations.length)
            throw new BadRequestException(violations.join('; '));

          const debit = await tx.wallet.updateMany({
            where: {
              id: payerWallet.id,
              userId: fromUserId,
              status: 'active',
              balance: { gte: amount },
            },
            data: { balance: { decrement: amount } },
          });
          if (!debit.count)
            throw new BadRequestException('Insufficient wallet balance');

          const credit = await tx.wallet.updateMany({
            where: {
              id: recipientWallet.id,
              userId: toUserId,
              status: 'active',
            },
            data: { balance: { increment: amount } },
          });
          if (!credit.count)
            throw new BadRequestException(
              'Recipient personal wallet is not active',
            );

          const txn = await tx.txn.create({
            data: {
              reference: `TX-${randomUUID()}`,
              type: 'settlement',
              amount,
              status: 'posted',
              paymentMethod: body.method === 'wallet' ? 'WALLET' : 'CASH',
              sourceWalletId: payerWallet.id,
              destinationWalletId: recipientWallet.id,
              description:
                body.method === 'wallet'
                  ? 'IOU wallet settlement'
                  : 'IOU manual cash settlement',
              createdBy: fromUserId,
            },
          });

          const settlement = await tx.iouSettlement.create({
            data: {
              fromUserId,
              toUserId,
              amount,
              method: body.method,
              txnId: txn.id,
              note: body.note ? String(body.note) : null,
            },
            include: { txn: { select: { id: true, reference: true } } },
          });
          if (body.method === 'wallet') {
            await tx.iouSettlementNotification.create({
              data: { userId: toUserId, settlementId: settlement.id },
            });
          }
          return {
            ...settlement,
            amount: money(settlement.amount),
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error?.code === 'P2034')
        throw new ConflictException(
          'Balance changed during settlement; reload and retry',
        );
      throw error;
    }
  }

  listSettlementNotifications(userId) {
    return this.prisma.iouSettlementNotification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        settlement: {
          select: {
            amount: true,
            fromUser: { select: { name: true } },
          },
        },
      },
    });
  }

  async settlementNotificationUnreadCount(userId) {
    const count = await this.prisma.iouSettlementNotification.count({
      where: { userId, isRead: false },
    });
    return { count };
  }

  async markSettlementNotificationRead(userId, notificationId) {
    const notification = await this.prisma.iouSettlementNotification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!notification) throw new NotFoundException('Notification not found');
    return this.prisma.iouSettlementNotification.update({
      where: { id: notificationId },
      data: { isRead: true },
    });
  }

  async markAllSettlementNotificationsRead(userId) {
    const result = await this.prisma.iouSettlementNotification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: result.count };
  }

  presentExpense(expense, shares = null) {
    const entries = expense.entries || [];
    const totalPaisa = toPaisa(expense.totalAmount);
    const resolvedShares =
      shares ||
      Object.fromEntries([
        [
          expense.paidById,
          totalPaisa -
            entries.reduce((sum, entry) => sum + toPaisa(entry.amount), 0),
        ],
        ...entries.map((entry) => [entry.debtorId, toPaisa(entry.amount)]),
      ]);
    return {
      id: expense.id,
      paidBy: expense.paidBy,
      title: expense.title,
      totalAmount: money(expense.totalAmount),
      splitMethod: expense.splitMethod,
      expenseDate: expense.expenseDate,
      note: expense.note,
      createdAt: expense.createdAt,
      shares: Object.entries(resolvedShares)
        .map(([userId, amount]) => ({
          userId,
          name:
            userId === expense.paidById
              ? expense.paidBy.name
              : entries.find((entry) => entry.debtorId === userId)?.debtor
                  ?.name,
          amount: fromPaisa(amount),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  requirePaisa(value, field) {
    const amount = parsePaisa(value);
    if (amount === null)
      throw new BadRequestException(
        `${field} must be a decimal amount with at most two fraction digits`,
      );
    return amount;
  }
}
