import {
  Injectable,
  Dependencies,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerService } from '../ledger/ledger.service';

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];
const METHODS = ['CASH', 'CARD', 'BANK TRANSFER', 'MOBILE BANKING', 'WALLET'];
// The income/expense pages use lower-case method names; map them onto METHODS.
const METHOD_ALIASES = {
  CASH: 'CASH',
  CARD: 'CARD',
  BANK: 'BANK TRANSFER',
  BANK_TRANSFER: 'BANK TRANSFER',
  BKASH: 'MOBILE BANKING',
  MOBILE_BANKING: 'MOBILE BANKING',
  WALLET: 'WALLET',
};
const TYPES = ['income', 'expense'];
const CATEGORY_SELECT = { select: { id: true, name: true, color: true, type: true } };
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

@Injectable()
@Dependencies(PrismaService, LedgerService)
export class RecurringPaymentsService {
  constructor(prisma, ledger) {
    this.prisma = prisma;
    this.ledger = ledger;
  }

  // Runs a due-payment check every minute while the backend is up
  onModuleInit() {
    this.timer = setInterval(() => this.processDue().catch((e) => console.error('processDue failed', e)), 60_000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  addInterval(date, frequency) {
    const d = new Date(date);
    if (frequency === 'DAILY') d.setUTCDate(d.getUTCDate() + 1);
    else if (frequency === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7);
    else if (frequency === 'YEARLY') d.setUTCFullYear(d.getUTCFullYear() + 1);
    else {
      // MONTHLY: clamp to the last day of the next month (Jan 31 -> Feb 28)
      const day = d.getUTCDate();
      d.setUTCDate(1);
      d.setUTCMonth(d.getUTCMonth() + 1);
      const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
      d.setUTCDate(Math.min(day, last));
    }
    return d;
  }

  normalizeMethod(value) {
    const raw = String(value || '').trim().toUpperCase();
    return METHOD_ALIASES[raw.replace(/\s+/g, '_')] || raw;
  }

  parseType(value) {
    const type = value === undefined || value === null || value === '' ? 'expense' : String(value).toLowerCase();
    if (!TYPES.includes(type)) throw new BadRequestException('type must be "income" or "expense"');
    return type;
  }

  // Optional category; it must be the user's own or a default, and match the type.
  async parseCategory(userId, categoryId, type) {
    if (categoryId === undefined || categoryId === null || categoryId === '') return null;
    const category = await this.prisma.category.findFirst({
      where: { id: String(categoryId), OR: [{ userId: null }, { userId }] },
    });
    if (!category) throw new BadRequestException('Category not found');
    if (category.type !== type) {
      throw new BadRequestException(`Category "${category.name}" is not an ${type} category`);
    }
    return category.id;
  }

  parseDescription(value) {
    const text = String(value ?? '').trim();
    if (text.length > 500) throw new BadRequestException('description must be 500 characters or fewer');
    return text || null;
  }

  // Money must have at most 2 decimal places (stored as Decimal(14, 2)).
  parseAmount(value) {
    const text = String(value ?? '').trim();
    if (!/^\d+(\.\d{1,2})?$/.test(text) || Number(text) <= 0 || Number(text) > 999999999999.99) {
      throw new BadRequestException('amount must be a positive number with at most 2 decimal places');
    }
    return text;
  }

  async create(userId, dto) {
    const amount = this.parseAmount(dto.amount);
    const frequency = String(dto.frequency || '').toUpperCase();
    const paymentMethod = this.normalizeMethod(dto.paymentMethod || 'CASH');
    // nextDueDate is accepted as an alias for startDate (forecast UI).
    const startDate = new Date(dto.startDate || dto.nextDueDate);
    const endDate = dto.endDate ? new Date(dto.endDate) : null;
    const type = this.parseType(dto.type);
    // Recipient is optional for forecast entries; fall back to the name.
    const recipient = String(dto.recipient || dto.name || '').trim();

    if (!dto.name || !String(dto.name).trim()) throw new BadRequestException('name is required');
    if (!recipient) throw new BadRequestException('recipient is required');
    if (!FREQUENCIES.includes(frequency)) throw new BadRequestException(`frequency must be one of ${FREQUENCIES.join(', ')}`);
    if (!METHODS.includes(paymentMethod)) throw new BadRequestException(`paymentMethod must be one of ${METHODS.join(', ')}`);
    if (isNaN(startDate.getTime())) throw new BadRequestException('startDate is invalid');
    if (endDate && (isNaN(endDate.getTime()) || endDate < startDate)) {
      throw new BadRequestException('endDate must be on or after startDate');
    }

    const categoryId = await this.parseCategory(userId, dto.categoryId, type);

    return this.prisma.recurringPayment.create({
      data: {
        userId,
        name: String(dto.name).trim(),
        recipient,
        amount,
        frequency,
        paymentMethod,
        startDate,
        nextDueDate: startDate,
        endDate,
        autoPay: dto.autoPay !== false,
        type,
        categoryId,
        description: this.parseDescription(dto.description),
        isActive: true,
      },
      include: { category: CATEGORY_SELECT },
    });
  }

  list(userId) {
    return this.prisma.recurringPayment.findMany({
      where: { userId },
      orderBy: { nextDueDate: 'asc' },
      include: { category: CATEGORY_SELECT },
    });
  }

  async findOwn(userId, id) {
    const rp = await this.prisma.recurringPayment.findFirst({ where: { id: String(id), userId } });
    if (!rp) throw new NotFoundException('Recurring payment not found');
    return rp;
  }

  // Edit any of the user-facing fields; status changes go through setActive/setStatus.
  async update(userId, id, dto = {}) {
    const rp = await this.findOwn(userId, id);
    const data = {};

    if (has(dto, 'name')) {
      const name = String(dto.name ?? '').trim();
      if (!name) throw new BadRequestException('name is required');
      data.name = name;
    }
    if (has(dto, 'recipient')) {
      const recipient = String(dto.recipient ?? '').trim();
      if (!recipient) throw new BadRequestException('recipient is required');
      data.recipient = recipient;
    }
    if (has(dto, 'amount')) data.amount = this.parseAmount(dto.amount);
    if (has(dto, 'frequency')) {
      const frequency = String(dto.frequency || '').toUpperCase();
      if (!FREQUENCIES.includes(frequency)) throw new BadRequestException(`frequency must be one of ${FREQUENCIES.join(', ')}`);
      data.frequency = frequency;
    }
    if (has(dto, 'paymentMethod')) {
      const paymentMethod = this.normalizeMethod(dto.paymentMethod);
      if (!METHODS.includes(paymentMethod)) throw new BadRequestException(`paymentMethod must be one of ${METHODS.join(', ')}`);
      data.paymentMethod = paymentMethod;
    }
    if (has(dto, 'nextDueDate')) {
      const next = new Date(dto.nextDueDate);
      if (isNaN(next.getTime())) throw new BadRequestException('nextDueDate is invalid');
      data.nextDueDate = next;
    }
    if (has(dto, 'endDate')) {
      const end = dto.endDate ? new Date(dto.endDate) : null;
      if (end && isNaN(end.getTime())) throw new BadRequestException('endDate is invalid');
      if (end && end < (data.nextDueDate || rp.startDate)) {
        throw new BadRequestException('endDate must be on or after the next due date');
      }
      data.endDate = end;
    }
    if (has(dto, 'autoPay')) data.autoPay = dto.autoPay === true || dto.autoPay === 'true';
    if (has(dto, 'description')) data.description = this.parseDescription(dto.description);

    const type = has(dto, 'type') ? this.parseType(dto.type) : rp.type;
    if (has(dto, 'type')) data.type = type;
    if (has(dto, 'categoryId') || (has(dto, 'type') && rp.categoryId)) {
      data.categoryId = await this.parseCategory(
        userId,
        has(dto, 'categoryId') ? dto.categoryId : rp.categoryId,
        type,
      );
    }

    return this.prisma.recurringPayment.update({
      where: { id: rp.id },
      data,
      include: { category: CATEGORY_SELECT },
    });
  }

  // Activate / deactivate (pause). Cancelled or completed schedules stay closed.
  async setActive(userId, id, isActive) {
    const rp = await this.findOwn(userId, id);
    if (rp.status === 'CANCELLED' || rp.status === 'COMPLETED') {
      throw new BadRequestException(`Already ${rp.status}`);
    }
    if (![true, false, 'true', 'false'].includes(isActive)) {
      throw new BadRequestException('isActive must be true or false');
    }
    const active = isActive === true || isActive === 'true';
    return this.prisma.recurringPayment.update({
      where: { id: rp.id },
      data: { isActive: active, status: active ? 'ACTIVE' : 'PAUSED' },
      include: { category: CATEGORY_SELECT },
    });
  }

  // Transactions keep their history; their link is cleared by the foreign key (SET NULL).
  async remove(userId, id) {
    const rp = await this.findOwn(userId, id);
    await this.prisma.recurringPayment.delete({ where: { id: rp.id } });
    return { deleted: true, id: rp.id };
  }

  async setStatus(userId, id, status) {
    if (!['ACTIVE', 'PAUSED', 'CANCELLED'].includes(status)) throw new BadRequestException('invalid status');
    const rp = await this.prisma.recurringPayment.findFirst({ where: { id, userId } });
    if (!rp) throw new NotFoundException('Recurring payment not found');
    if (rp.status === 'CANCELLED' || rp.status === 'COMPLETED') throw new BadRequestException(`Already ${rp.status}`);
    return this.prisma.recurringPayment.update({ where: { id }, data: { status, isActive: status === 'ACTIVE' } });
  }

  // Posts a ledger entry for every auto-pay payment that is due, then moves nextDueDate forward
  async processDue() {
    const now = new Date();
    const due = await this.prisma.recurringPayment.findMany({
      where: { status: 'ACTIVE', isActive: true, autoPay: true, nextDueDate: { lte: now } },
    });
    let processed = 0;

    for (const rp of due) {
      let next = rp.nextDueDate;
      // Catch up if the app was offline for several periods
      while (next <= now && (!rp.endDate || next <= rp.endDate)) {
        const dueAt = next;
        await this.prisma.ledgerEntry.upsert({
          where: { userId_reference: { userId: rp.userId, reference: `REC-${rp.id}-${dueAt.toISOString().slice(0, 10)}` } },
          update: {},
          create: {
            userId: rp.userId,
            reference: `REC-${rp.id}-${dueAt.toISOString().slice(0, 10)}`,
            direction: rp.type === 'income' ? 'IN' : 'OUT',
            amount: rp.amount,
            paymentMethod: rp.paymentMethod,
            status: 'COMPLETED',
            description: `Recurring: ${rp.name} to ${rp.recipient}`,
            source: 'RECURRING',
            occurredAt: dueAt,
            recurringPaymentId: rp.id,
          },
        });
        processed++;
        next = this.addInterval(next, rp.frequency);
      }
      const finished = rp.endDate && next > rp.endDate;
      await this.prisma.recurringPayment.update({
        where: { id: rp.id },
        data: { nextDueDate: next, status: finished ? 'COMPLETED' : 'ACTIVE', isActive: !finished },
      });
    }
    return { processed };
  }
}
