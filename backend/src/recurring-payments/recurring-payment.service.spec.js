jest.mock('@nestjs/common', () => ({
  BadRequestException: class BadRequestException extends Error {},
  Dependencies: () => (target) => target,
  Injectable: () => (target) => target,
  NotFoundException: class NotFoundException extends Error {},
  ForbiddenException: class ForbiddenException extends Error {},
}));
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));
jest.mock('../ledger/ledger.service', () => ({
  LedgerService: class LedgerService {},
}));

import { BadRequestException } from '@nestjs/common';
import { RecurringPaymentsService } from './recurring-payment.service';

afterEach(() => {
  jest.useRealTimers();
});

describe('RecurringPaymentsService.create', () => {
  it('uses the service name as the employee payee', async () => {
    const created = {
      id: 'amazon-prime',
      name: 'Amazon Prime',
      recipient: 'Amazon Prime',
      autoPay: true,
      nextDueDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
    };
    const create = jest.fn().mockResolvedValue(created);
    const tx = { recurringPayment: { create } };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'employee-1',
          name: 'Employee One',
          role: { name: 'employee' },
        }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await service.create('employee-1', {
      name: 'Amazon Prime',
      amount: 150,
      frequency: 'MONTHLY',
      paymentMethod: 'CARD',
      startDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Amazon Prime',
          recipient: 'Amazon Prime',
          kind: 'PERSONAL',
          startDate: expect.any(Date),
        }),
      }),
    );
  });

  it('immediately processes an auto-pay schedule that starts today', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T21:00:00.000Z'));
    const now = new Date();
    const created = {
      id: 'netflix',
      autoPay: true,
      nextDueDate: new Date('2026-12-18T00:00:00.000Z'),
    };
    const findUnique = jest.fn().mockResolvedValue({
      ...created,
      nextDueDate: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
      status: 'ACTIVE',
    });
    const tx = {
      recurringPayment: {
        create: jest.fn().mockResolvedValue(created),
        findUnique,
      },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'employee-1',
          name: 'Employee One',
          role: { name: 'employee' },
        }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new RecurringPaymentsService(prisma, {});
    const processDue = jest
      .spyOn(service, 'processDue')
      .mockResolvedValue({ processed: 1 });

    await service.create('employee-1', {
      name: 'Netflix',
      amount: 150,
      frequency: 'MONTHLY',
      paymentMethod: 'CARD',
      startDate: '2026-12-18',
    });

    expect(processDue).toHaveBeenCalledWith('employee-1', 'netflix', tx);
    expect(findUnique).toHaveBeenCalledWith({ where: { id: 'netflix' } });
  });

  it('treats a date-only start as today in the schedule timezone', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T21:00:00.000Z'));
    const tx = {
      recurringPayment: {
        create: jest.fn().mockResolvedValue({
          id: 'gemini',
          autoPay: true,
          nextDueDate: new Date('2026-12-18T00:00:00.000Z'),
        }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'gemini',
          status: 'ACTIVE',
        }),
      },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'employee-1',
          name: 'Employee One',
          role: { name: 'employee' },
        }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new RecurringPaymentsService(prisma, {});
    const processDue = jest
      .spyOn(service, 'processDue')
      .mockResolvedValue({ processed: 1 });

    await service.create('employee-1', {
      name: 'Gemini',
      amount: 100,
      frequency: 'MONTHLY',
      paymentMethod: 'CARD',
      startDate: '2026-12-18',
    });

    expect(processDue).toHaveBeenCalledWith('employee-1', 'gemini', tx);
  });
});

describe('RecurringPaymentsService.continueRecurring', () => {
  it('continues a completed schedule indefinitely and clears unread ending alerts', async () => {
    const updated = { id: 'recurring-1', endDate: null, status: 'ACTIVE' };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'employee' },
          departmentId: null,
          managedDepartment: null,
        }),
      },
      recurringPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'recurring-1',
          userId: 'user-1',
          status: 'COMPLETED',
          endDate: new Date('2026-12-19T00:00:00.000Z'),
        }),
        update: jest.fn().mockResolvedValue(updated),
      },
      paymentNotification: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((operations) => Promise.all(operations)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(
      service.continueRecurring('user-1', 'recurring-1', 'INDEFINITE'),
    ).resolves.toBe(updated);

    expect(prisma.recurringPayment.update).toHaveBeenCalledWith({
      where: { id: 'recurring-1' },
      data: { endDate: null, status: 'ACTIVE' },
    });
    expect(prisma.paymentNotification.updateMany).toHaveBeenCalledWith({
      where: {
        recurringPaymentId: 'recurring-1',
        isRead: false,
      },
      data: { isRead: true },
    });
  });
});

describe('RecurringPaymentsService.processDue', () => {
  it('debits a department wallet and records matching salary ledger entries atomically', async () => {
    const dueAt = new Date(Date.now() - 60_000);
    const recurringPayment = {
      id: 'salary-1',
      userId: 'manager-1',
      recipientUserId: 'employee-1',
      departmentId: 'department-1',
      categoryId: 'payroll',
      kind: 'SALARY',
      name: 'Monthly salary',
      recipient: 'Employee One',
      amount: 1200,
      frequency: 'MONTHLY',
      paymentMethod: 'WALLET',
      nextDueDate: dueAt,
      endDate: null,
      user: { name: 'Manager One' },
    };
    const ledgerUpsert = jest.fn().mockResolvedValue({});
    const notificationUpdateMany = jest.fn().mockResolvedValue({ count: 0 });
    const txnCreate = jest.fn().mockResolvedValue({});
    const walletUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const walletUpdate = jest.fn().mockResolvedValue({});
    const transactionClient = {
      txn: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: txnCreate,
      },
      department: {
        findUnique: jest.fn().mockResolvedValue({
          wallets: [
            { id: 'department-wallet', status: 'active' },
            { id: 'other-department-wallet', status: 'active' },
          ],
        }),
      },
      wallet: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'employee-wallet', status: 'active' }),
        updateMany: walletUpdateMany,
        update: walletUpdate,
      },
      ledgerEntry: { upsert: ledgerUpsert },
      paymentNotification: { updateMany: notificationUpdateMany },
      recurringPayment: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'employee' },
          departmentId: null,
          managedDepartment: null,
        }),
      },
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([recurringPayment]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((callback) => callback(transactionClient)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(service.processDue('manager-1')).resolves.toEqual({
      processed: 1,
    });

    expect(walletUpdateMany).toHaveBeenCalledWith({
      where: {
        id: 'department-wallet',
        status: 'active',
        balance: { gte: recurringPayment.amount },
      },
      data: { balance: { decrement: recurringPayment.amount } },
    });
    expect(walletUpdate).toHaveBeenCalledWith({
      where: { id: 'employee-wallet' },
      data: { balance: { increment: recurringPayment.amount } },
    });
    expect(transactionClient.wallet.findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'employee-1',
        type: 'Personal',
        departmentId: null,
        status: 'active',
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(txnCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'transfer',
          sourceWalletId: 'department-wallet',
          destinationWalletId: 'employee-wallet',
          recurringPaymentId: 'salary-1',
        }),
      }),
    );
    expect(ledgerUpsert).toHaveBeenCalledTimes(2);
    expect(
      ledgerUpsert.mock.calls.map(([call]) => call.create.direction),
    ).toEqual(['OUT', 'IN']);
    expect(ledgerUpsert.mock.calls[0][0].create.description).toBe(
      'Salary payment to Employee One',
    );
    expect(notificationUpdateMany).toHaveBeenCalledWith({
      where: {
        recurringPaymentId: 'salary-1',
        type: { in: ['UPCOMING', 'OVERDUE'] },
        dueDate: dueAt,
        isRead: false,
      },
      data: { isRead: true },
    });
  });

  it('charges a personal wallet for a due service and keeps it active through its end date', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T21:00:00.000Z'));
    const dueAt = new Date('2026-12-18T00:00:00.000Z');
    const endDate = new Date('2026-12-20T00:00:00.000Z');
    const walletUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const txnCreate = jest.fn().mockResolvedValue({});
    const ledgerUpsert = jest.fn().mockResolvedValue({});
    const notificationUpdateMany = jest.fn().mockResolvedValue({ count: 0 });
    const scheduleUpdateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      txn: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: txnCreate,
      },
      wallet: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'personal-wallet',
          status: 'active',
        }),
        updateMany: walletUpdateMany,
      },
      ledgerEntry: { upsert: ledgerUpsert },
      paymentNotification: { updateMany: notificationUpdateMany },
      recurringPayment: { updateMany: scheduleUpdateMany },
    };
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'amazon-prime',
            userId: 'employee-1',
            kind: 'PERSONAL',
            name: 'Amazon Prime',
            recipient: 'Amazon Prime',
            amount: 150,
            frequency: 'MONTHLY',
            paymentMethod: 'CARD',
            nextDueDate: dueAt,
            endDate,
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(service.processDue('employee-1')).resolves.toEqual({
      processed: 1,
    });

    expect(walletUpdateMany).toHaveBeenCalledWith({
      where: {
        id: 'personal-wallet',
        status: 'active',
        balance: { gte: 150 },
      },
      data: { balance: { decrement: 150 } },
    });
    expect(tx.wallet.findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'employee-1',
        type: 'Personal',
        departmentId: null,
        status: 'active',
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(txnCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'expense',
          sourceWalletId: 'personal-wallet',
          recurringPaymentId: 'amazon-prime',
          description: 'Recurring payment: Amazon Prime',
        }),
      }),
    );
    expect(ledgerUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          userId: 'employee-1',
          direction: 'OUT',
          source: 'RECURRING',
          description: 'Recurring payment: Amazon Prime',
        }),
      }),
    );
    expect(scheduleUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'ACTIVE' }),
      }),
    );
    expect(notificationUpdateMany).toHaveBeenCalledWith({
      where: {
        recurringPaymentId: 'amazon-prime',
        type: { in: ['UPCOMING', 'OVERDUE'] },
        dueDate: dueAt,
        isRead: false,
      },
      data: { isRead: true },
    });
  });

  it('does not record a payment when the personal wallet has insufficient funds', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const txnCreate = jest.fn();
    const ledgerUpsert = jest.fn();
    const tx = {
      txn: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: txnCreate,
      },
      wallet: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'personal-wallet',
          status: 'active',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      ledgerEntry: { upsert: ledgerUpsert },
      recurringPayment: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'netflix',
            userId: 'employee-1',
            kind: 'PERSONAL',
            name: 'Netflix',
            recipient: 'Netflix',
            amount: 150,
            frequency: 'MONTHLY',
            paymentMethod: 'CARD',
            nextDueDate: new Date(Date.now() - 60_000),
            endDate: null,
          },
        ]),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(service.processDue('employee-1')).resolves.toEqual({ processed: 0 });
    expect(txnCreate).not.toHaveBeenCalled();
    expect(ledgerUpsert).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledWith(
      'Auto-pay failed for schedule netflix: Insufficient personal wallet balance',
    );
    errorSpy.mockRestore();
  });
});

describe('RecurringPaymentsService.continueRecurring', () => {
  it('can continue a completed schedule without a prior end date', async () => {
    const now = new Date();
    const updated = { id: 'legacy-1', status: 'ACTIVE' };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'employee' },
          departmentId: null,
          managedDepartment: null,
        }),
      },
      recurringPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'legacy-1',
          userId: 'employee-1',
          status: 'COMPLETED',
          endDate: null,
          nextDueDate: new Date(now.getTime() - 24 * 60 * 60 * 1000),
        }),
        update: jest.fn().mockResolvedValue(updated),
      },
      paymentNotification: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn((operations) => Promise.all(operations)),
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(
      service.continueRecurring('employee-1', 'legacy-1', 1),
    ).resolves.toBe(updated);

    const [updateCall] = prisma.recurringPayment.update.mock.calls[0];
    expect(updateCall.data.status).toBe('ACTIVE');
    expect(updateCall.data.endDate).toBeInstanceOf(Date);
    expect(updateCall.data.nextDueDate.toISOString().slice(0, 10)).toBe(
      now.toISOString().slice(0, 10),
    );
  });

  it('does not continue a cancelled schedule', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'employee' },
          departmentId: null,
          managedDepartment: null,
        }),
      },
      recurringPayment: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'recurring-1',
          status: 'CANCELLED',
          endDate: new Date('2026-12-19T00:00:00.000Z'),
        }),
      },
    };
    const service = new RecurringPaymentsService(prisma, {});

    await expect(
      service.continueRecurring('user-1', 'recurring-1'),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.recurringPayment.update).toBeUndefined();
  });
});


describe('RecurringPaymentsService.addInterval', () => {
  const service = new RecurringPaymentsService({}, {});
  const iso = (date) => date.toISOString().slice(0, 10);

  it('repeats every N days and every N weeks', () => {
    const start = new Date('2026-12-23T00:00:00.000Z');
    expect(iso(service.addInterval(start, 'DAILY', 3))).toBe('2026-12-26');
    expect(iso(service.addInterval(start, 'WEEKLY', 2))).toBe('2027-01-06');
  });

  it('keeps the original day of the month after a short month', () => {
    const february = service.addInterval(new Date('2027-01-31T00:00:00.000Z'), 'MONTHLY', 1, 31);
    expect(iso(february)).toBe('2027-02-28');
    expect(iso(service.addInterval(february, 'MONTHLY', 1, 31))).toBe('2027-03-31');
  });
});

describe('RecurringPaymentsService.create (managers)', () => {
  it('lets a manager schedule a personal subscription from their own wallet', async () => {
    const create = jest.fn().mockResolvedValue({
      id: 'netflix',
      autoPay: true,
      nextDueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
    });
    const tx = { recurringPayment: { create } };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'manager-1',
          name: 'Manager One',
          departmentId: 'dept-1',
          role: { name: 'manager' },
          managedDepartment: { id: 'dept-1' },
        }),
      },
      $transaction: jest.fn((callback) => callback(tx)),
    };

    await new RecurringPaymentsService(prisma, {}).create('manager-1', {
      kind: 'PERSONAL',
      name: 'Netflix',
      amount: 500,
      frequency: 'MONTHLY',
      paymentMethod: 'CARD',
      startDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'PERSONAL', departmentId: null, recipient: 'Netflix' }),
      }),
    );
  });
});