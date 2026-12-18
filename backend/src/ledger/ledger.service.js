import {
  Injectable,
  Dependencies,
  BadRequestException,
  ForbiddenException,
  NotFoundException
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const METHODS = ['CASH', 'CARD', 'BANK TRANSFER', 'MOBILE BANKING', 'WALLET'];
const STATUSES = ['PENDING', 'COMPLETED', 'FAILED', 'REVERSED'];

// Maps a wallet transaction status to a ledger status
const txnLedgerStatus = (status) => {
  const value = String(status || '').toLowerCase();
  if (value === 'posted') return 'COMPLETED';
  if (['failed', 'rejected', 'declined', 'cancelled'].includes(value)) return 'FAILED';
  if (value === 'reversed') return 'REVERSED';
  return 'PENDING';
};
@Injectable()
@Dependencies(PrismaService)
export class LedgerService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  newReference(prefix = 'TXN') {
    return `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;
  }

  //Validates one entry. Returns {data} or {error}
  validate(raw) {
    const amount = Number(raw.amount);
    const direction = String(raw.direction || '').toUpperCase();
    // const paymentMethod = String(raw.paymentMethod || '').toUpperCase();
    const paymentMethod = String(raw.paymentMethod || '').toUpperCase().replace(/_/g, ' ');
    const status = String(raw.status || 'COMPLETED').toUpperCase();
    const occurredAt = new Date(raw.occurredAt);

    if (!Number.isFinite(amount) || amount <= 0)
      return { error: 'amount must be a positive number' };
    if (!['IN', 'OUT'].includes(direction))
      return { error: 'direction must be IN or OUT' };
    if (!METHODS.includes(paymentMethod))
      return {
                error: `paymentMethod must be one of ${METHODS.join(', ')}`,
      };
    if (!STATUSES.includes(status))
      return { error: `status must be one of ${STATUSES.join(', ')}` };
    if (isNaN(occurredAt.getTime())) return { error: 'date is invalid' };

    //Need
    return {
      data: {
        reference: raw.reference
          ? String(raw.reference).trim()
          : this.newReference(),
        direction,
        amount,
        paymentMethod,
        status,
        occurredAt,
        description: raw.description ? String(raw.description).trim() : null,
      },
    };
  }

  // Manual record of a single transaction
  async create(userId, dto) {
    await this.assertCanRecord(userId);
    const { data, error } = this.validate(dto);
    if (error) throw new BadRequestException(error);
    try {
      return await this.prisma.ledgerEntry.create({
        data: { ...data, userId, source: 'MANUAL' },
      });
    } catch (e) {
      if (e.code === 'P2002')
        throw new BadRequestException('Reference already exists');
      throw e;
    }
  }

  // Real money movement from the ledger page: a manager or admin pays a salary or a department expense
  async sendPayment(userId, dto) {
    await this.assertCanRecord(userId);

    const kind = String(dto.kind || '').toUpperCase();
    const amount = Number(dto.amount);
    const paymentMethod = String(dto.paymentMethod || 'WALLET').toUpperCase().replace(/_/g, ' ');
    const note = String(dto.note || '').trim().slice(0, 200);

    if (!['SALARY', 'DEPARTMENTAL'].includes(kind)) {
      throw new BadRequestException('Choose salary or department payment');
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('amount must be a positive number');
    }
    if (!METHODS.includes(paymentMethod)) {
      throw new BadRequestException(`paymentMethod must be one of ${METHODS.join(', ')}`);
    }
    if (!dto.categoryId) throw new BadRequestException('Choose an expense category');
    if (kind === 'SALARY' && !dto.recipientUserId) throw new BadRequestException('Choose an employee');

    const payer = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        name: true,
        departmentId: true,
        role: { select: { name: true } },
        managedDepartment: { select: { id: true } },
      },
    });
    const roleName = String(payer?.role?.name || '').toLowerCase().replace(/[\s-]+/g, '_');
    const isAdmin = ['org_admin', 'organization_admin', 'admin'].includes(roleName);
    const departmentId = isAdmin
      ? String(dto.departmentId || '')
      : payer?.managedDepartment?.id || payer?.departmentId;
    if (!departmentId) throw new BadRequestException('Choose a department');

    const department = await this.prisma.department.findUnique({
      where: { id: departmentId },
      include: { wallet: true },
    });
    if (!department) throw new NotFoundException('Department not found');
    if (!isAdmin && department.managerId !== userId) {
      throw new ForbiddenException('You can only pay from your own department wallet');
    }
    if (!department.wallet || department.wallet.status !== 'active') {
      throw new BadRequestException('The department needs an active wallet');
    }

    const category = await this.prisma.category.findFirst({
      where: { id: dto.categoryId, type: 'expense', userId: null },
      select: { id: true },
    });
    if (!category) throw new BadRequestException('Choose a valid expense category');

    let employee = null;
    let recipient = String(dto.recipient || '').trim();
    if (kind === 'SALARY') {
      employee = await this.prisma.user.findFirst({
        where: { id: dto.recipientUserId, status: 'active', departmentId, role: { name: 'employee' } },
        include: { wallet: true },
      });
      if (!employee) throw new BadRequestException('Choose an active employee in this department');
      if (!employee.wallet || employee.wallet.status !== 'active') {
        throw new BadRequestException('This employee needs an active wallet to receive money');
      }
      recipient = employee.name;
    } else if (!recipient) {
      throw new BadRequestException('Enter who or what you are paying');
    }

    const base = kind === 'SALARY' ? `Salary payment to ${recipient}` : `Department payment to ${recipient}`;
    const description = note ? `${base} (${note})` : base;
    const reference = this.newReference('PAY');
    const when = new Date();

    return this.prisma.$transaction(async (tx) => {
      const debit = await tx.wallet.updateMany({
        where: { id: department.wallet.id, status: 'active', balance: { gte: amount } },
        data: { balance: { decrement: amount } },
      });
      if (!debit.count) throw new BadRequestException('Insufficient department wallet balance');
      if (employee) {
        await tx.wallet.update({
          where: { id: employee.wallet.id },
          data: { balance: { increment: amount } },
        });
      }

      await tx.txn.create({
        data: {
          reference,
          type: employee ? 'transfer' : 'expense',
          categoryId: category.id,
          amount,
          status: 'posted',
          paymentMethod: paymentMethod.replace(/ /g, '_'),
          sourceWalletId: department.wallet.id,
          destinationWalletId: employee ? employee.wallet.id : null,
          description,
          createdBy: userId,
          occurredAt: when,
        },
      });

      const common = { reference, amount, paymentMethod, status: 'COMPLETED', source: 'TRANSACTION', occurredAt: when };
      await tx.ledgerEntry.create({ data: { ...common, userId, direction: 'OUT', description } });
      if (employee) {
        await tx.ledgerEntry.create({
          data: { ...common, userId: employee.id, direction: 'IN', description: `Salary from ${payer.name}` },
        });
      }
      return { reference, amount, recipient };
    });
  }


  async assertCanRecord(userId) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: { select: { name: true } } },
    });
    const roleName = String(user?.role?.name || '')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const allowedRoles = new Set([
      'manager',
      'dept_admin',
      'department_admin',
      'department_manager',
      'departmental_admin',
      'departmental_manager',
      'admin',
      'org_admin',
      'organization_admin',
    ]);
    if (!allowedRoles.has(roleName)) {
      throw new ForbiddenException(
        'Only managers and admins can manually record ledger transactions',
      );
    }
  }

  // Paginated ledger + running totals
  async list(userId, query) {
    await this.syncFromTransactions({
      OR: [{ createdBy: userId }, { destinationWallet: { is: { userId } } }],
    });
    return this.listByWhere({ userId }, query);
  }

  async listTeam(userId, query) {
    const scope = await this.resolveTeamScope(userId);
    await this.syncFromTransactions(
      scope.departmentId
        ? {
            OR: [
              { creator: { is: { departmentId: scope.departmentId } } },
              {
                destinationWallet: {
                  is: { user: { is: { departmentId: scope.departmentId } } },
                },
              },
            ],
          }
        : {},
    );
    return this.listByWhere(
      scope.where,
      query,
      {
        scope: scope.scope,
        ...(scope.departmentName && { departmentName: scope.departmentName }),
      },
      true,
    );
  }

  // The ledger rows (one per affected user) that a wallet transaction produces
  entriesForTxn(txn) {
    const status = txnLedgerStatus(txn.status);
    const entries = [];
    if (txn.sourceWalletId || ['expense', 'payout'].includes(txn.type)) {
      entries.push({ userId: txn.createdBy, direction: 'OUT', status, reference: txn.reference });
    }
    const receiverId =
      txn.destinationWallet?.userId ||
      (['deposit', 'payin'].includes(txn.type) ? txn.createdBy : null);
    if (receiverId) {
      const sameUser = entries.some((entry) => entry.userId === receiverId);
      entries.push({
        userId: receiverId,
        direction: 'IN',
        status,
        reference: sameUser ? `${txn.reference}-IN` : txn.reference,
      });
    }
    return entries;
  }

  // Copies wallet transactions into the ledger. Safe to run repeatedly.
  // Recurring payments are skipped because they write their own ledger rows.
  async syncFromTransactions(txnWhere) {
    try {
      const txns = await this.prisma.txn.findMany({
        where: { recurringPaymentId: null, ...txnWhere },
        include: { destinationWallet: { select: { userId: true } } },
      });
      if (!txns.length) return;

      const references = txns.flatMap((txn) => [txn.reference, `${txn.reference}-IN`]);
      const existing = await this.prisma.ledgerEntry.findMany({
        where: { reference: { in: references } },
        select: { userId: true, reference: true, status: true },
      });
      const known = new Map(existing.map((e) => [`${e.userId}:${e.reference}`, e.status]));

      for (const txn of txns) {
        for (const entry of this.entriesForTxn(txn)) {
          if (known.get(`${entry.userId}:${entry.reference}`) === entry.status) continue;
          try {
            await this.prisma.ledgerEntry.upsert({
              where: {
                userId_reference: { userId: entry.userId, reference: entry.reference },
              },
              update: { status: entry.status },
              create: {
                userId: entry.userId,
                reference: entry.reference,
                direction: entry.direction,
                amount: txn.amount,
                paymentMethod: String(txn.paymentMethod || 'WALLET')
                  .toUpperCase()
                  .replace(/_/g, ' '),
                status: entry.status,
                description: txn.description || `${txn.type} transaction`,
                source: 'TRANSACTION',
                occurredAt: txn.occurredAt,
              },
            });
          } catch (e) {
            if (e.code !== 'P2002') throw e; // another request just created it
          }
        }
      }
    } catch (e) {
      console.error('ledger sync from transactions failed', e);
    }
  }

  async resolveTeamScope(userId) {
    const viewer = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        departmentId: true,
        role: { select: { name: true, permissions: true } },
      },
    });
    const permissions = Array.isArray(viewer?.role?.permissions)
      ? viewer.role.permissions
      : [];
    const roleName = String(viewer?.role?.name || '')
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const organizationAdminRoles = new Set([
      'org_admin',
      'organization_admin',
    ]);
    const departmentManagerRoles = new Set([
      'manager',
      'dept_admin',
      'department_admin',
      'department_manager',
      'departmental_admin',
      'departmental_manager',
    ]);

    if (
      permissions.includes('ledger:read:organization') ||
      organizationAdminRoles.has(roleName)
    ) {
      return { scope: 'organization', where: {} };
    }

    if (
      !permissions.includes('ledger:read:department') &&
      !departmentManagerRoles.has(roleName)
    )
      throw new ForbiddenException('You cannot view team ledger entries');

    let department = await this.prisma.department.findUnique({
      where: { managerId: userId },
      select: { id: true, name: true },
    });
    if (!department && viewer?.departmentId) {
      department = await this.prisma.department.findUnique({
        where: { id: viewer.departmentId },
        select: { id: true, name: true },
      });
    }
    if (!department)
      throw new ForbiddenException('You do not manage a department');

    return {
      scope: 'department',
      departmentId: department.id,
      departmentName: department.name,
      where: { user: { is: { departmentId: department.id } } },
    };
  }

  async listByWhere(where, query, scope, includeUser = false) {
    const page = Math.max(parseInt(query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(query.limit) || 20, 1), 100);

    const [items, total, ins, outs] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where,
        orderBy: { occurredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        ...(includeUser && {
          include: {
            user: {
              select: {
                name: true,
                department: { select: { name: true } },
              },
            },
          },
        }),
      }),
      this.prisma.ledgerEntry.count({ where }),
      this.prisma.ledgerEntry.aggregate({
        where: { ...where, direction: 'IN', status: 'COMPLETED' },
        _sum: { amount: true },
      }),
      this.prisma.ledgerEntry.aggregate({
        where: { ...where, direction: 'OUT', status: 'COMPLETED' },
        _sum: { amount: true },
      }),
    ]);

    const totalIn = Number(ins._sum.amount || 0);
    const totalOut = Number(outs._sum.amount || 0);
    return {
      items,
      total,
      page,
      limit,
      totals: { in: totalIn, out: totalOut, net: totalIn - totalOut },
      ...scope,
    };
  }

  // ---- CSV import ----
  // Minimal CSV parser (handles quoted fields). Header names are case-insensitive.
  parseCsv(text) {
    const rows = [];
    let row = [],
      field = '',
      inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQuotes) {
        if (c === '"' && text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (c === '"') inQuotes = false;
        else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field);
        field = '';
        if (row.some((v) => v.trim() !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some((v) => v.trim() !== '')) rows.push(row);
    return rows;
  }

  // Expected header: reference,date,description,direction,amount,paymentMethod,status
  async importCsv(userId, { csv, fileName }) {
    await this.assertCanRecord(userId);
    if (!csv || typeof csv !== 'string')
      throw new BadRequestException('csv text is required');
    const rows = this.parseCsv(csv);
    if (rows.length < 2)
      throw new BadRequestException(
        'CSV needs a header row and at least one data row',
      );

    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (name) => header.indexOf(name.toLowerCase());
    for (const required of ['date', 'direction', 'amount', 'paymentmethod']) {
      if (col(required) === -1)
        throw new BadRequestException(`Missing column: ${required}`);
    }

    const valid = [];
    const errors = [];
    const seen = new Set();

    rows.slice(1).forEach((r, i) => {
      const get = (n) => (col(n) === -1 ? undefined : r[col(n)]);
      const { data, error } = this.validate({
        reference: get('reference'),
        occurredAt: get('date'),
        description: get('description'),
        direction: get('direction'),
        amount: get('amount'),
        paymentMethod: get('paymentmethod'),
        status: get('status') || undefined,
      });
      const line = i + 2;
      if (error) return errors.push({ line, error });
      if (seen.has(data.reference))
        return errors.push({ line, error: 'duplicate reference in file' });
      seen.add(data.reference);
      valid.push(data);
    });

    // Reject references that already exist for this user
    const existing = await this.prisma.ledgerEntry.findMany({
      where: { userId, reference: { in: valid.map((v) => v.reference) } },
      select: { reference: true },
    });
    const existingSet = new Set(existing.map((e) => e.reference));
    const toInsert = valid.filter((v) => {
      if (existingSet.has(v.reference)) {
        errors.push({
          line: '-',
          error: `reference ${v.reference} already exists`,
        });
        return false;
      }
      return true;
    });

    const batch = await this.prisma.$transaction(async (tx) => {
      const b = await tx.importBatch.create({
        data: {
          userId,
          fileName: fileName || null,
          totalRows: rows.length - 1,
          importedRows: toInsert.length,
          failedRows: rows.length - 1 - toInsert.length,
        },
      });
      if (toInsert.length) {
        await tx.ledgerEntry.createMany({
          data: toInsert.map((d) => ({
            ...d,
            userId,
            source: 'IMPORT',
            importBatchId: b.id,
          })),
        });
      }
      return b;
    });

    return {
      batchId: batch.id,
      imported: toInsert.length,
      failed: rows.length - 1 - toInsert.length,
      errors,
    };
  }
}
