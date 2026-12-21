import {
  Injectable,
  Dependencies,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from './transactions.service';
import {
  addDaysKey,
  dhakaDateKey,
  dhakaDayStart,
  dhakaNoon,
  dhakaToday,
  parseDateKey,
} from '../lib/dhaka-time';
import { dec, money, parsePositiveAmount } from '../lib/money';
import { EXPENSE_TYPES, INCOME_TYPES } from './transaction-types';

// Txn.type values counted as income or expense in personal reports.
// "income" is used by manual entries; settlement is an outgoing IOU payment.
export { EXPENSE_TYPES, INCOME_TYPES } from './transaction-types';

// Public (lower-case) payment methods and how they are stored in txn.payment_method.
// Stored values stay upper-case to match the existing wallet code.
export const PAYMENT_METHODS = ['cash', 'bkash', 'bank', 'card', 'wallet'];
const METHOD_TO_DB = {
  cash: 'CASH',
  bkash: 'BKASH',
  bank: 'BANK_TRANSFER',
  card: 'CARD',
  wallet: 'WALLET',
};
// Older rows use a few other spellings; map them onto the public names.
const DB_TO_METHOD = {
  CASH: 'cash',
  BKASH: 'bkash',
  MOBILE_BANKING: 'bkash',
  BANK_TRANSFER: 'bank',
  BANK: 'bank',
  CARD: 'card',
  WALLET: 'wallet',
};
const METHOD_FILTER = {
  cash: ['CASH'],
  bkash: ['BKASH', 'MOBILE_BANKING'],
  bank: ['BANK_TRANSFER', 'BANK'],
  card: ['CARD'],
  wallet: ['WALLET'],
};

const EARLIEST_DATE = '2000-01-01';
const MAX_DESCRIPTION = 500;

const INCLUDE = {
  category: { select: { id: true, name: true, color: true, type: true } },
  sourceWallet: { select: { id: true, name: true } },
  destinationWallet: { select: { id: true, name: true } },
};

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

export const flowType = (txnType) =>
  INCOME_TYPES.includes(txnType)
    ? 'income'
    : EXPENSE_TYPES.includes(txnType)
      ? 'expense'
      : txnType;

export const publicMethod = (stored) =>
  DB_TO_METHOD[stored] || String(stored || '').toLowerCase();

@Injectable()
@Dependencies(PrismaService, TransactionsService)
export class IncomeExpenseService {
  constructor(prisma, transactions) {
    this.prisma = prisma;
    this.transactions = transactions;
  }

  /* ───────── shared helpers (also used by savings goals and reports) ───────── */

  // Posted money in minus posted money out, for transactions the user recorded.
  // Transfers between wallets are not income or spending, so they are left out.
  async getRecordedNetFunds(userId, client = this.prisma) {
    const sum = async (types) => {
      const agg = await client.txn.aggregate({
        where: { createdBy: userId, status: 'posted', type: { in: types } },
        _sum: { amount: true },
      });
      return dec(agg._sum.amount);
    };
    const income = await sum(INCOME_TYPES);
    const expenses = await sum(EXPENSE_TYPES);
    return { income, expenses, net: income.sub(expenses) };
  }

  serialize(t) {
    const wallet = t.sourceWallet ?? t.destinationWallet ?? null;
    return {
      id: t.id,
      reference: t.reference,
      type: flowType(t.type),
      rawType: t.type,
      amount: money(t.amount),
      date: dhakaDateKey(t.occurredAt),
      occurredAt: t.occurredAt,
      status: t.status,
      paymentMethod: publicMethod(t.paymentMethod),
      category: t.category
        ? { id: t.category.id, name: t.category.name, color: t.category.color }
        : null,
      description: t.description ?? '',
      isManual: t.isManual,
      editable: t.isManual,
      walletLinked: Boolean(t.sourceWalletId || t.destinationWalletId),
      wallet: wallet ? { id: wallet.id, name: wallet.name } : null,
      recurringPaymentId: t.recurringPaymentId ?? null,
      hasReceipt: Boolean(t.receiptPath),
    };
  }

  /* ───────── validation ───────── */

  parseType(value) {
    if (value !== 'income' && value !== 'expense') {
      throw new BadRequestException('type must be "income" or "expense"');
    }
    return value;
  }

  parseMethod(value) {
    const method = String(value ?? '')
      .trim()
      .toLowerCase();
    if (!PAYMENT_METHODS.includes(method)) {
      throw new BadRequestException(
        `paymentMethod must be one of: ${PAYMENT_METHODS.join(', ')}`,
      );
    }
    return method;
  }

  parseEntryDate(value) {
    const key =
      value === undefined || value === null || value === ''
        ? dhakaToday()
        : value;
    parseDateKey(key, 'date');
    if (key > dhakaToday())
      throw new BadRequestException('date cannot be in the future');
    if (key < EARLIEST_DATE)
      throw new BadRequestException('date is too far in the past');
    return key;
  }

  parseDescription(value) {
    const text = String(value ?? '').trim();
    if (text.length > MAX_DESCRIPTION) {
      throw new BadRequestException(
        `description must be ${MAX_DESCRIPTION} characters or fewer`,
      );
    }
    return text || null;
  }

  async findUsableCategory(userId, categoryId, type) {
    if (!categoryId) throw new BadRequestException('categoryId is required');
    const category = await this.prisma.category.findFirst({
      where: { id: String(categoryId), OR: [{ userId: null }, { userId }] },
    });
    if (!category) throw new BadRequestException('Category not found');
    if (category.type !== type) {
      throw new BadRequestException(
        `Category "${category.name}" is not an ${type} category`,
      );
    }
    return category;
  }

  async findOwnRecurring(userId, recurringPaymentId) {
    if (!recurringPaymentId) return null;
    const rp = await this.prisma.recurringPayment.findFirst({
      where: { id: String(recurringPaymentId), userId },
      select: { id: true },
    });
    if (!rp) throw new BadRequestException('Recurring payment not found');
    return rp.id;
  }

  newReference() {
    return `MN-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  }

  /* ───────── list / filter ───────── */

  async list(userId, query = {}) {
    const and = [{ createdBy: userId }];

    if (query.type) {
      if (query.type === 'income') and.push({ type: { in: INCOME_TYPES } });
      else if (query.type === 'expense')
        and.push({ type: { in: EXPENSE_TYPES } });
      else if (query.type === 'transfer') and.push({ type: 'transfer' });
      else
        throw new BadRequestException(
          'type must be income, expense or transfer',
        );
    }

    if (query.from) {
      parseDateKey(query.from, 'from');
      and.push({ occurredAt: { gte: dhakaDayStart(query.from) } });
    }
    if (query.to) {
      parseDateKey(query.to, 'to');
      and.push({ occurredAt: { lt: dhakaDayStart(addDaysKey(query.to, 1)) } });
    }
    if (query.from && query.to && query.from > query.to) {
      throw new BadRequestException('from must be on or before to');
    }

    if (query.categoryId) {
      and.push({
        categoryId:
          query.categoryId === 'uncategorized'
            ? null
            : String(query.categoryId),
      });
    }

    if (query.paymentMethod) {
      const method = this.parseMethod(query.paymentMethod);
      and.push({ paymentMethod: { in: METHOD_FILTER[method] } });
    }

    if (query.status) and.push({ status: String(query.status) });

    const q = String(query.q ?? query.search ?? '').trim();
    if (q) {
      and.push({
        OR: [
          { description: { contains: q, mode: 'insensitive' } },
          { reference: { contains: q, mode: 'insensitive' } },
          { category: { name: { contains: q, mode: 'insensitive' } } },
        ],
      });
    }

    const limit = Math.min(Math.max(parseInt(query.limit, 10) || 50, 1), 200);
    const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
    const where = { AND: and };

    const sumFor = async (types) => {
      const agg = await this.prisma.txn.aggregate({
        where: { AND: [...and, { status: 'posted', type: { in: types } }] },
        _sum: { amount: true },
      });
      return dec(agg._sum.amount);
    };

    const [rows, total, income, expenses] = await Promise.all([
      this.prisma.txn.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        skip: offset,
        take: limit,
      }),
      this.prisma.txn.count({ where }),
      sumFor(INCOME_TYPES),
      sumFor(EXPENSE_TYPES),
    ]);

    return {
      items: rows.map((t) => this.serialize(t)),
      total,
      limit,
      offset,
      totals: {
        income: money(income),
        expenses: money(expenses),
        net: money(income.sub(expenses)),
      },
    };
  }

  /* ───────── create ───────── */

  async create(userId, body = {}) {
    const type = this.parseType(body.type);
    const amount = parsePositiveAmount(body.amount);
    const method = this.parseMethod(body.paymentMethod);
    const dateKey = this.parseEntryDate(body.date);
    const description = this.parseDescription(body.description);
    const category = await this.findUsableCategory(
      userId,
      body.categoryId,
      type,
    );
    const recurringPaymentId = await this.findOwnRecurring(
      userId,
      body.recurringPaymentId,
    );

    const walletId = body.walletId ? String(body.walletId) : null;
    if (method === 'wallet' && !walletId) {
      throw new BadRequestException(
        'Choose the wallet this entry was paid from or into',
      );
    }
    if (method !== 'wallet' && walletId) {
      throw new BadRequestException(
        'walletId is only allowed when paymentMethod is "wallet"',
      );
    }

    if (!walletId) {
      const txn = await this.prisma.txn.create({
        data: {
          reference: this.newReference(),
          type,
          amount,
          status: 'posted',
          paymentMethod: METHOD_TO_DB[method],
          categoryId: category.id,
          description,
          isManual: true,
          recurringPaymentId,
          occurredAt: dhakaNoon(dateKey),
          createdBy: userId,
        },
        include: INCLUDE,
      });
      return this.serialize(txn);
    }

    // Wallet-linked entries move real money, so they are recorded at the
    // moment they happen (daily/monthly wallet limits depend on it).
    if (dateKey !== dhakaToday()) {
      throw new BadRequestException(
        'Wallet payments can only be recorded for today',
      );
    }

    if (type === 'expense') {
      // Reuse the existing wallet flow: limits, approval requests and balance checks.
      const created = await this.transactions.createTransactionForUser(
        userId,
        {
          amount: amount.toFixed(2),
          sourceAccount: `wallet:${walletId}`,
          paymentMethod: 'WALLET',
          categoryId: category.id,
          description,
          requestApproval: Boolean(body.requestApproval),
        },
        { isManual: true, recurringPaymentId },
      );
      const txn = await this.prisma.txn.findUnique({
        where: { id: created.id },
        include: INCLUDE,
      });
      return this.serialize(txn);
    }

    // Income into one of the user's wallets.
    const wallet = await this.prisma.wallet.findFirst({
      where: {
        id: walletId,
        OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
      },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');
    if (wallet.status !== 'active')
      throw new BadRequestException('Wallet is not active');

    const txn = await this.prisma.$transaction(async (tx) => {
      await tx.wallet.update({
        where: { id: wallet.id },
        data: { balance: { increment: amount } },
      });
      return tx.txn.create({
        data: {
          reference: this.newReference(),
          type: 'income',
          amount,
          status: 'posted',
          paymentMethod: 'WALLET',
          destinationWalletId: wallet.id,
          categoryId: category.id,
          description,
          isManual: true,
          recurringPaymentId,
          occurredAt: new Date(),
          createdBy: userId,
        },
        include: INCLUDE,
      });
    });
    return this.serialize(txn);
  }

  /* ───────── edit ───────── */

  async findOwnManual(userId, id) {
    const txn = await this.prisma.txn.findFirst({
      where: { id: String(id), createdBy: userId },
    });
    if (!txn) throw new NotFoundException('Transaction not found');
    if (!txn.isManual) {
      throw new BadRequestException(
        'Only manually recorded income and expenses can be edited or deleted here',
      );
    }
    return txn;
  }

  async update(userId, id, body = {}) {
    const txn = await this.findOwnManual(userId, id);
    const walletLinked = Boolean(txn.sourceWalletId || txn.destinationWalletId);
    const currentType = flowType(txn.type);

    if (walletLinked) {
      // Money already moved; only labels may change. To change the amount,
      // delete the entry (which reverses the wallet) and record it again.
      const blocked = [
        'type',
        'amount',
        'date',
        'paymentMethod',
        'walletId',
      ].filter((key) => has(body, key) && body[key] !== undefined);
      const changed = blocked.filter((key) => {
        if (key === 'type') return body.type !== currentType;
        if (key === 'amount') return !dec(body.amount).eq(txn.amount);
        if (key === 'date') return body.date !== dhakaDateKey(txn.occurredAt);
        if (key === 'paymentMethod')
          return String(body.paymentMethod).toLowerCase() !== 'wallet';
        return true;
      });
      if (changed.length) {
        throw new BadRequestException(
          `Wallet entries cannot change ${changed.join(', ')}. Delete the entry and record it again.`,
        );
      }
    }

    const type = has(body, 'type') ? this.parseType(body.type) : currentType;
    const data = {};

    if (!walletLinked) {
      if (has(body, 'type')) data.type = type;
      if (has(body, 'amount')) data.amount = parsePositiveAmount(body.amount);
      if (has(body, 'date'))
        data.occurredAt = dhakaNoon(this.parseEntryDate(body.date));
      if (has(body, 'paymentMethod')) {
        const method = this.parseMethod(body.paymentMethod);
        if (method === 'wallet') {
          throw new BadRequestException(
            'A wallet payment cannot be added by editing; record a new wallet entry instead',
          );
        }
        data.paymentMethod = METHOD_TO_DB[method];
      }
    }

    if (has(body, 'description'))
      data.description = this.parseDescription(body.description);

    // The category must exist and match the (possibly new) type.
    const categoryId = has(body, 'categoryId')
      ? body.categoryId
      : txn.categoryId;
    if (has(body, 'categoryId') || has(body, 'type')) {
      data.categoryId = (
        await this.findUsableCategory(userId, categoryId, type)
      ).id;
    }

    if (has(body, 'recurringPaymentId')) {
      data.recurringPaymentId = await this.findOwnRecurring(
        userId,
        body.recurringPaymentId,
      );
    }

    

    const updated = await this.prisma.txn.update({
      where: { id: txn.id },
      data,
      include: INCLUDE,
    });
    return this.serialize(updated);
  }

  /* ───────── delete ───────── */

  async remove(userId, id) {
    const txn = await this.findOwnManual(userId, id);
    const walletId = txn.sourceWalletId || txn.destinationWalletId || null;

    await this.prisma.$transaction(async (tx) => {
      if (txn.status === 'posted' && txn.sourceWalletId) {
        // Give the spent money back to the wallet.
        await tx.wallet.update({
          where: { id: txn.sourceWalletId },
          data: { balance: { increment: txn.amount } },
        });
      }
      if (txn.status === 'posted' && txn.destinationWalletId) {
        // Take recorded income back out, but never below zero.
        const r = await tx.wallet.updateMany({
          where: { id: txn.destinationWalletId, balance: { gte: txn.amount } },
          data: { balance: { decrement: txn.amount } },
        });
        if (r.count === 0) {
          throw new BadRequestException(
            'This income has already been spent from the wallet, so it cannot be deleted',
          );
        }
      }
      await tx.txn.delete({ where: { id: txn.id } });
    });

    return { deleted: true, id: txn.id, walletId };
  }
}
