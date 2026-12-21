import {
  Injectable,
  Dependencies,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { randomInt, randomUUID } from 'node:crypto';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { EXPENSE_TYPES } from './transaction-types';

const PAYMENT_METHODS = [
  'CASH',
  'WALLET',
  'BANK_TRANSFER',
  'CARD',
  'MOBILE_BANKING',
];
const RECEIPT_DIR =
  process.env.RECEIPT_DIR || join(process.cwd(), 'uploads', 'receipts');
function currentDhakaMonth() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year').value;
  const m = parts.find((p) => p.type === 'month').value;
  return `${y}-${m}`;
}

function monthRangeDhaka(ym) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)) {
    throw new BadRequestException('month must be in YYYY-MM format');
  }
  const [y, m] = ym.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1, -6, 0, 0, 0));
  const end = new Date(Date.UTC(y, m, 1, -6, 0, 0, 0));
  return { start, end };
}

function shiftMonth(ym, delta) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function currentDhakaDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function dayRangeDhaka(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, d, -6, 0, 0, 0));
  const end = new Date(Date.UTC(y, m - 1, d + 1, -6, 0, 0, 0));
  return { start, end };
}
@Injectable()
@Dependencies(PrismaService)
export class TransactionsService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async getTransactionForWallet(walletId) {
    const txns = await this.prisma.txn.findMany({
      where: {
        OR: [{ sourceWalletId: walletId }, { destinationWalletId: walletId }],
      },
      orderBy: { occurredAt: 'desc' },
      take: 5, // latest few only for wallet detail view
      include: {
        sourceWallet: { select: { id: true, name: true } },
        destinationWallet: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true } },
      },
    });

    return txns.map((t) => {
      const isOut = t.sourceWalletId === walletId;
      return {
        id: t.id,
        reference: t.reference,
        amount: t.amount,
        status: t.status,
        paymentMethod: t.paymentMethod,
        description: t.description,
        categoryId: t.categoryId,
        occurredAt: t.occurredAt,
        receiptPath: t.receiptPath,
        receiptOriginalName: t.receiptOriginalName,
        direction: isOut ? 'out' : 'in',
        counterparty: isOut ? t.destinationWallet : t.sourceWallet,
        createdBy: t.creator,
      };
    });
  }
  async getAllTransactionForUser(userId) {
    const txns = await this.prisma.txn.findMany({
      where: {
        OR: [
          { createdBy: userId },
          { destinationWallet: { is: { userId } } },
        ],
        NOT: [
          { sourceWallet: { status: 'frozen' } },
          { destinationWallet: { status: 'frozen' } },
        ],
      },
      orderBy: { occurredAt: 'desc' },
      take: 50,
      include: {
        sourceWallet: { select: { id: true, name: true } },
        destinationWallet: { select: { id: true, name: true } },
        creator: { select: { id: true, name: true, email: true } },
        externalAccount: {
          select: {
            id: true,
            label: true,
            method: true,
            providerName: true,
            accountLast4: true,
          },
        },
      },
    });

    return txns.map((t) => {
      const externalAcc = t.externalAccount
        ? { id: t.externalAccount.id, name: t.externalAccount.label }
        : null;

      return {
        id: t.id,
        reference: t.reference,
        amount: t.amount,
        status: t.status,
        paymentMethod: t.paymentMethod,
        description: t.description,
        categoryId: t.categoryId,
        occurredAt: t.occurredAt,
        receiptPath: t.receiptPath,
        receiptOriginalName: t.receiptOriginalName,
        type: this.getTxnType(t),
        source: t.sourceWallet ?? (t.destinationWallet ? externalAcc : null),
        destination:
          t.destinationWallet ?? (t.sourceWallet ? externalAcc : null),
        createdBy: t.creator ?? null,
      };
    });
  }

  async findLimitViolations(userId, walletId, amount, client = this.prisma) {
    const membership = await client.walletMember.findFirst({
      where: { userId, walletId, status: 'active' },
      select: {
        perTransactionLimit: true,
        dailyLimit: true,
        monthlyLimit: true,
      },
    });
    if (!membership) return [];

    const value = new Prisma.Decimal(amount);
    const violations = [];
    if (
      membership.perTransactionLimit &&
      value.gt(membership.perTransactionLimit)
    ) {
      violations.push('Per-transaction spending limit exceeded');
    }

    // Use fixed UTC calendar windows so limits behave consistently across hosts.
    const now = new Date();
    const dayStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const monthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    );
    const sumSince = async (start) => {
      const aggregate = await client.txn.aggregate({
        where: {
          sourceWalletId: walletId,
          status: { in: ['posted', 'completed'] },
          occurredAt: { gte: start },
        },
        _sum: { amount: true },
      });
      return aggregate._sum.amount || new Prisma.Decimal(0);
    };

    if (membership.dailyLimit) {
      const dailySpend = await sumSince(dayStart);
      if (dailySpend.plus(value).gt(membership.dailyLimit))
        violations.push('Daily spending limit exceeded');
    }
    if (membership.monthlyLimit) {
      const monthlySpend = await sumSince(monthStart);
      if (monthlySpend.plus(value).gt(membership.monthlyLimit))
        violations.push('Monthly spending limit exceeded');
    }
    return violations;
  }

  // A missing wallet side means the other side is an external account.
  getTxnType(t) {
    if (
      ['loan_disbursement', 'loan_repayment', 'settlement'].includes(t.type)
    ) {
      return t.type;
    }
    if (t.type === 'income') return 'income'; // manual income entries
    if (t.paymentMethod === 'CASH') return 'expense';
    if (t.sourceWalletId && t.destinationWalletId) return 'transfer';
    if (t.sourceWalletId) return t.externalAccountId ? 'payout' : 'expense';
    return t.externalAccountId ? 'payin' : 'deposit';
  }

  // Returns a list of human-readable limit violations. Empty means allowed.
  // A null limit means "no limit".
  // Limits only apply to wallet members — the wallet's direct owner is exempt.
  async findLimitViolations(wallet, member, amount, userId, sourceWalletId) {
    const violations = [];
    if (wallet.userId === userId) return violations;

    if (wallet.perTransactionLimit && amount.gt(wallet.perTransactionLimit)) {
      violations.push(
        `Amount is over the wallet per-transaction limit of ${wallet.perTransactionLimit}`,
      );
    }
    if (member?.perTransactionLimit && amount.gt(member.perTransactionLimit)) {
      violations.push(
        `Amount is over your per-transaction limit of ${member.perTransactionLimit}`,
      );
    }

    if (member?.dailyLimit || wallet.dailyLimit) {
      const { start, end } = dayRangeDhaka(currentDhakaDay());
      const spent = await this.sumSpent(userId, sourceWalletId, start, end);
      if (wallet.dailyLimit && spent.add(amount).gt(wallet.dailyLimit)) {
        violations.push(
          `This would exceed the wallet daily limit of ${wallet.dailyLimit}`,
        );
      }
      if (member?.dailyLimit && spent.add(amount).gt(member.dailyLimit)) {
        violations.push(
          `This would exceed your daily limit of ${member.dailyLimit}`,
        );
      }
    }

    if (member?.monthlyLimit || wallet.monthlyLimit) {
      const { start, end } = monthRangeDhaka(currentDhakaMonth());
      const spent = await this.sumSpent(userId, sourceWalletId, start, end);
      if (wallet.monthlyLimit && spent.add(amount).gt(wallet.monthlyLimit)) {
        violations.push(
          `This would exceed the wallet monthly limit of ${wallet.monthlyLimit}`,
        );
      }
      if (member?.monthlyLimit && spent.add(amount).gt(member.monthlyLimit)) {
        violations.push(
          `This would exceed your monthly limit of ${member.monthlyLimit}`,
        );
      }
    }

    return violations;
  }

  async sumSpent(userId, walletId, start, end) {
    const agg = await this.prisma.txn.aggregate({
      where: {
        createdBy: userId,
        sourceWalletId: walletId,
        status: { in: ['posted', 'pending_approval'] },
        occurredAt: { gte: start, lt: end },
      },
      _sum: { amount: true },
    });
    return new Prisma.Decimal(agg._sum.amount ?? 0);
  }

  // Work out which manager should review a limit-breaching transaction.
  // Department wallets go to the department manager. Personal wallets owned by
  // a manager go to that manager. Anything else falls back to the creator's
  // department manager so approvals always reach a real reviewer.
  async resolveApproverId(wallet, creatorId) {
    if (wallet.departmentId && wallet.department?.managerId) {
      return wallet.department.managerId;
    }

    if (wallet.userId) {
      const owner = wallet.user ?? (await this.prisma.user.findUnique({
        where: { id: wallet.userId },
        select: { id: true, role: { select: { name: true } } },
      }));
      if (owner && ['manager', 'org_admin'].includes(owner.role?.name)) {
        return owner.id;
      }
    }

    const creator = await this.prisma.user.findUnique({
      where: { id: creatorId },
      select: { department: { select: { managerId: true } } },
    });
    const creatorManager = creator?.department?.managerId ?? null;
    if (creatorManager && creatorManager !== creatorId) return creatorManager;

    return wallet.userId ?? null;
  }

  // `extra` lets callers (e.g. manual income/expense tracking) set additional
  // txn columns such as isManual; regular callers leave it out.
  async createTransactionForUser(userId, body, extra = {}) {
    const amount = new Prisma.Decimal(body.amount);
    if (amount.lte(0))
      throw new BadRequestException('Amount must be greater than 0');

    const [srcKind, srcId] = String(body.sourceAccount).split(':');
    const [dstKind, dstId] = String(body.destinationAccount).split(':');

    const sourceWalletId = srcKind === 'wallet' ? srcId : null;
    const destinationWalletId = dstKind === 'wallet' ? dstId : null;
    const externalAccountId =
      srcKind === 'bank' ? srcId : dstKind === 'bank' ? dstId : null;

    let paymentMethod = body.paymentMethod
      ? String(body.paymentMethod).toUpperCase()
      : null;

    if (paymentMethod && !PAYMENT_METHODS.includes(paymentMethod)) {
      throw new BadRequestException('Invalid payment method');
    }

    // If the client did not say how it was paid, work it out from the accounts.
    if (!paymentMethod) {
      if (externalAccountId) {
        paymentMethod = 'BANK_TRANSFER';
      } else if (sourceWalletId && destinationWalletId) {
        paymentMethod = 'WALLET';
      } else if (!sourceWalletId && !destinationWalletId) {
        throw new BadRequestException(
          'Choose both a source and a destination, or record a cash transaction',
        );
      } else {
        throw new BadRequestException(
          'Choose both a source and a destination, or record a cash transaction',
        );
      }
    }

    if (paymentMethod === 'CASH') {
      throw new BadRequestException(
        'Cash transactions must be created with a receipt using POST /users/me/transactions/cash',
      );
    }
    if (!sourceWalletId && !destinationWalletId) {
      throw new BadRequestException('One side must be a wallet');
    }

    let needsApproval = false;
    let approverIdForTxn = null;
    let approvalReason = null;

    if (sourceWalletId) {
      // Find the wallet first if the user is associated with it at all, so we
      // can tell "spending stopped" apart from "wallet not found".
      const wallet = await this.prisma.wallet.findFirst({
        where: {
          id: sourceWalletId,
          OR: [
            { userId },
            { members: { some: { userId, status: 'active' } } },
          ],
        },
        include: {
          department: { select: { managerId: true } },
          user: { select: { id: true, role: { select: { name: true } } } },
        },
      });
      if (!wallet) throw new NotFoundException('Wallet not found');
      if (wallet.status !== 'active')
        throw new BadRequestException('Wallet is not active');

      // Limits. The wallet owner has no member row, so member can be null.
      const member = await this.prisma.walletMember.findUnique({
        where: { walletId_userId: { walletId: sourceWalletId, userId } },
      });

      // Members (not the direct owner) need active spending permission.
      if (wallet.userId !== userId) {
        if (!member || member.status !== 'active') {
          throw new ForbiddenException(
            'You are not an active member of this wallet',
          );
        }
        if (!member.canSpend) {
          throw new ForbiddenException(
            'Your spending access to this wallet has been stopped',
          );
        }
      }

      const violations = await this.findLimitViolations(
        wallet,
        member,
        amount,
        userId,
        sourceWalletId,
      );

      // Destination checks, only when the destination is a wallet.
      if (destinationWalletId) {
        if (destinationWalletId === sourceWalletId) {
          throw new BadRequestException(
            'Source and destination cannot be the same wallet',
          );
        }

        const destination = await this.prisma.wallet.findUnique({
          where: { id: destinationWalletId },
        });
        if (!destination)
          throw new NotFoundException('Destination wallet not found');
        if (destination.status !== 'active')
          throw new BadRequestException('Destination wallet is not active');

        // Internal transfers between department wallets must cross departments.
        if (
          destination.type === 'Department' &&
          destination.departmentId &&
          destination.departmentId === wallet.departmentId
        ) {
          throw new BadRequestException(
            'Destination wallet must belong to another department',
          );
        }

        // A member (not the owner) cannot send this wallet's money to their own wallet.
        const isOwner = wallet.userId === userId;
        if (!isOwner && destination.userId === userId) {
          throw new ForbiddenException(
            'You cannot transfer from this wallet to your own wallet',
          );
        }
      }

      if (violations.length > 0) {
        const approverId = await this.resolveApproverId(wallet, userId);
        if (!approverId) {
          throw new BadRequestException(
            'No manager is assigned to approve this transaction',
          );
        }

        if (!body.requestApproval) {
          const approver = await this.prisma.user.findUnique({
            where: { id: approverId },
            select: { id: true, name: true },
          });
          throw new ConflictException({
            message: 'Transaction requires manager approval',
            requiresApproval: true,
            violations,
            approver: approver
              ? { id: approver.id, name: approver.name }
              : null,
          });
        }

        needsApproval = true;
        approverIdForTxn = approverId;
        approvalReason = violations.join('; ');
      }

      if (wallet.balance.lt(amount)) {
        throw new BadRequestException('Insufficient balance');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (!needsApproval) {
        if (sourceWalletId) {
          const r = await tx.wallet.updateMany({
            where: { id: sourceWalletId, balance: { gte: amount } },
            data: { balance: { decrement: amount } },
          });
          if (r.count === 0)
            throw new BadRequestException('Insufficient balance');
        }

        if (destinationWalletId) {
          await tx.wallet.update({
            where: { id: destinationWalletId },
            data: { balance: { increment: amount } },
          });
        }
      }

      const txn = await tx.txn.create({
        data: {
          reference: `TX-${randomInt(100000, 1000000)}`,
          type: this.getTxnType({
            paymentMethod,
            sourceWalletId,
            destinationWalletId,
            externalAccountId,
          }),
          paymentMethod,
          amount,
          status: needsApproval ? 'pending_approval' : 'posted',
          categoryId: body.categoryId || body.category || null,
          description: body.description,
          sourceWalletId,
          destinationWalletId,
          externalAccountId,
          createdBy: userId,
          approverId: approverIdForTxn,
          approvalReason,
          ...extra,
        },
        include: {
          sourceWallet: { select: { id: true, name: true } },
          destinationWallet: { select: { id: true, name: true } },
          externalAccount: { select: { id: true, label: true } },
        },
      });
      return txn;
    });
  }

  validateReceiptFile(file) {
    if (!file?.buffer) {
      throw new BadRequestException('Receipt file is required');
    }

    if (file.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Receipt must be 10MB or smaller');
    }

    const isImage = String(file.mimetype || '').startsWith('image/');
    const isPdf = file.mimetype === 'application/pdf';
    if (!isImage && !isPdf) {
      throw new BadRequestException('Receipt must be an image or PDF');
    }

    const originalName = file.originalname || 'receipt';
    const originalExt = extname(originalName).toLowerCase();
    const ext = /^\.[a-z0-9]{1,8}$/i.test(originalExt)
      ? originalExt
      : isPdf
        ? '.pdf'
        : '.img';

    return { originalName, ext };
  }

  async createCashTransactionForUser(userId, body, file) {
    const amount = new Prisma.Decimal(body.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Amount must be greater than 0');
    }

    if (body.sourceAccount || body.destinationAccount) {
      throw new BadRequestException(
        'Cash transactions cannot be linked to a wallet or account',
      );
    }

    const { originalName, ext } = this.validateReceiptFile(file);

    await mkdir(RECEIPT_DIR, { recursive: true });

    const reference = `TX-${randomInt(100000, 1000000)}`;
    const filename = `${reference}-${randomUUID()}${ext}`;
    const fullPath = join(RECEIPT_DIR, filename);
    await writeFile(fullPath, file.buffer);

    try {
      return await this.prisma.$transaction((tx) =>
        tx.txn.create({
          data: {
            reference,
            type: 'expense',
            paymentMethod: 'CASH',
            amount,
            status: 'posted',
            categoryId: body.categoryId || body.category || null,
            description: body.description,
            sourceWalletId: null,
            destinationWalletId: null,
            externalAccountId: null,
            createdBy: userId,
            receiptPath: `uploads/receipts/${filename}`,
            receiptOriginalName: originalName,
          },
          include: {
            category: { select: { id: true, name: true, color: true } },
          },
        }),
      );
    } catch (err) {
      await unlink(fullPath).catch(() => {});
      throw err;
    }
  }

  async getReceiptForTransaction(userId, txnId) {
    const myWallet = {
      OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
    };

    const txn = await this.prisma.txn.findFirst({
      where: {
        id: txnId,
        OR: [
          { createdBy: userId },
          { sourceWallet: myWallet },
          { destinationWallet: myWallet },
        ],
      },
      select: { id: true, receiptPath: true, receiptOriginalName: true },
    });
    if (!txn) throw new NotFoundException('Transaction not found');
    if (!txn.receiptPath) {
      throw new NotFoundException('No receipt attached to this transaction');
    }

    const filename = basename(txn.receiptPath);
    const fullPath = join(RECEIPT_DIR, filename);
    try {
      await access(fullPath);
    } catch {
      throw new NotFoundException('Receipt file not found');
    }

    const mimeByExt = {
      '.pdf': 'application/pdf',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
      '.bmp': 'image/bmp',
      '.svg': 'image/svg+xml',
    };
    const mime =
      mimeByExt[extname(filename).toLowerCase()] || 'application/octet-stream';

    return {
      fullPath,
      originalName: txn.receiptOriginalName || filename,
      mime,
    };
  }

  async attachReceipt(userId, txnId, file) {
    const { originalName, ext } = this.validateReceiptFile(file);

    const txn = await this.prisma.txn.findFirst({
      where: { id: txnId, createdBy: userId },
    });
    if (!txn) throw new NotFoundException('Transaction not found');

    await mkdir(RECEIPT_DIR, { recursive: true });

    const filename = `${txn.reference}-${randomUUID()}${ext}`;
    await writeFile(join(RECEIPT_DIR, filename), file.buffer);

    const updated = await this.prisma.txn.update({
      where: { id: txn.id },
      data: {
        receiptPath: `uploads/receipts/${filename}`,
        receiptOriginalName: originalName,
      },
    });

    return {
      id: updated.id,
      receiptPath: updated.receiptPath,
      receiptOriginalName: updated.receiptOriginalName,
    };
  }

  async listApprovals(userId) {
    const txns = await this.prisma.txn.findMany({
      where: {
        OR: [
          { approverId: userId },
          {
            status: 'pending_approval',
            sourceWallet: {
              OR: [{ userId }, { department: { managerId: userId } }],
            },
          },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        sourceWallet: { select: { id: true, name: true } },
        destinationWallet: { select: { id: true, name: true } },
        externalAccount: { select: { id: true, label: true } },
        creator: { select: { id: true, name: true, email: true } },
        category: { select: { id: true, name: true, color: true } },
      },
    });

    return txns.map((t) => {
      const externalAcc = t.externalAccount
        ? { id: t.externalAccount.id, name: t.externalAccount.label }
        : null;

      return {
        id: t.id,
        reference: t.reference,
        amount: t.amount,
        status: t.status,
        paymentMethod: t.paymentMethod,
        type: this.getTxnType(t),
        description: t.description,
        approvalReason: t.approvalReason,
        occurredAt: t.occurredAt,
        createdAt: t.createdAt,
        approvedAt: t.approvedAt,
        source: t.sourceWallet ?? (t.destinationWallet ? externalAcc : null),
        destination:
          t.destinationWallet ?? (t.sourceWallet ? externalAcc : null),
        creator: t.creator,
        category: t.category ?? null,
      };
    });
  }

  async decideApproval(userId, txnId, approve) {
    const txn = await this.prisma.txn.findUnique({ where: { id: txnId } });
    if (!txn) throw new NotFoundException('Transaction not found');
    if (txn.status !== 'pending_approval') {
      throw new BadRequestException('Transaction is not pending approval');
    }

    let allowed = txn.approverId === userId;
    if (!allowed) {
      const [user, source] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { role: { select: { name: true } } },
        }),
        txn.sourceWalletId
          ? this.prisma.wallet.findUnique({
              where: { id: txn.sourceWalletId },
              select: {
                userId: true,
                department: { select: { managerId: true } },
              },
            })
          : null,
      ]);
      allowed =
        user?.role?.name === 'org_admin' ||
        source?.userId === userId ||
        source?.department?.managerId === userId;
    }
    if (!allowed) {
      throw new ForbiddenException(
        'You are not allowed to decide this transaction',
      );
    }

    if (!approve) {
      return this.prisma.txn.update({
        where: { id: txnId },
        data: { status: 'rejected' },
      });
    }

    return this.prisma.$transaction(async (tx) => {
      if (txn.sourceWalletId) {
        const r = await tx.wallet.updateMany({
          where: { id: txn.sourceWalletId, balance: { gte: txn.amount } },
          data: { balance: { decrement: txn.amount } },
        });
        if (r.count === 0)
          throw new BadRequestException('Insufficient balance');
      }
      if (txn.destinationWalletId) {
        await tx.wallet.update({
          where: { id: txn.destinationWalletId },
          data: { balance: { increment: txn.amount } },
        });
      }
      return tx.txn.update({
        where: { id: txnId },
        data: {
          status: 'posted',
          approverId: txn.approverId ?? userId,
          approvedAt: new Date(),
        },
      });
    });
  }
  async getExpenseAnalytics(userId, monthParam) {
    const month = monthParam || currentDhakaMonth();
    const prevMonth = shiftMonth(month, -1);
    const sixMonthsAgo = shiftMonth(month, -5);

    const { start: windowStart } = monthRangeDhaka(sixMonthsAgo);
    const { end: windowEnd } = monthRangeDhaka(month);

    // Only the user's own spending, so totals match Income & Expenses and
    // Reports. Spending by others from a shared wallet is not counted.
    const txns = await this.prisma.txn.findMany({
      where: {
        status: 'posted',
        type: { in: EXPENSE_TYPES },
        occurredAt: { gte: windowStart, lt: windowEnd },
        createdBy: userId,
      },
      include: {
        category: { select: { id: true, name: true, color: true } },
      },
    });

    const { start: curStart, end: curEnd } = monthRangeDhaka(month);
    const { start: prevStart, end: prevEnd } = monthRangeDhaka(prevMonth);

    const byCategory = new Map();
    const monthlyTotals = new Map();
    for (let i = -5; i <= 0; i++) {
      monthlyTotals.set(shiftMonth(month, i), new Prisma.Decimal(0));
    }

    let currentTotal = new Prisma.Decimal(0);
    let previousTotal = new Prisma.Decimal(0);

    for (const t of txns) {
      const amt = new Prisma.Decimal(t.amount);
      const ym = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Dhaka',
        year: 'numeric',
        month: '2-digit',
      })
        .format(t.occurredAt)
        .slice(0, 7);

      if (monthlyTotals.has(ym)) {
        monthlyTotals.set(ym, monthlyTotals.get(ym).add(amt));
      }

      const catKey = t.category?.id || 'uncategorized';
      const catName = t.category?.name || 'Uncategorized';
      const catColor = t.category?.color || '#6B6080';

      if (!byCategory.has(catKey)) {
        byCategory.set(catKey, {
          categoryId: t.category?.id || null,
          name: catName,
          color: catColor,
          currentAmount: new Prisma.Decimal(0),
          previousAmount: new Prisma.Decimal(0),
          count: 0,
        });
      }
      const entry = byCategory.get(catKey);

      if (t.occurredAt >= curStart && t.occurredAt < curEnd) {
        currentTotal = currentTotal.add(amt);
        entry.currentAmount = entry.currentAmount.add(amt);
        entry.count += 1;
      } else if (t.occurredAt >= prevStart && t.occurredAt < prevEnd) {
        previousTotal = previousTotal.add(amt);
        entry.previousAmount = entry.previousAmount.add(amt);
      }
    }

    const totalNum = Number(currentTotal.toFixed(2));
    const categories = Array.from(byCategory.values())
      .filter((c) => c.currentAmount.gt(0) || c.previousAmount.gt(0))
      .map((c) => {
        const cur = Number(c.currentAmount.toFixed(2));
        const prev = Number(c.previousAmount.toFixed(2));
        return {
          categoryId: c.categoryId,
          name: c.name,
          color: c.color,
          amount: cur,
          previousAmount: prev,
          count: c.count,
          sharePct: totalNum > 0 ? Math.round((cur / totalNum) * 100) : 0,
          momChangePct:
            prev > 0
              ? Math.round(((cur - prev) / prev) * 100)
              : cur > 0
                ? 100
                : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    const prevNum = Number(previousTotal.toFixed(2));
    const momDelta = Number((totalNum - prevNum).toFixed(2));
    const momDeltaPct =
      prevNum > 0
        ? Math.round((momDelta / prevNum) * 100)
        : totalNum > 0
          ? 100
          : 0;

    const monthlyTrend = Array.from(monthlyTotals.entries()).map(
      ([ym, dec]) => {
        const [y, m] = ym.split('-').map(Number);
        const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
          month: 'short',
          timeZone: 'UTC',
        });
        return { month: ym, label, totalSpent: Number(dec.toFixed(2)) };
      },
    );

    return {
      month,
      previousMonth: prevMonth,
      totalSpent: totalNum,
      previousTotalSpent: prevNum,
      momDelta,
      momDeltaPct,
      categories,
      monthlyTrend,
    };
  }
}
