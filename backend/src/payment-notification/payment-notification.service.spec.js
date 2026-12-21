jest.mock('@nestjs/common', () => ({
  Dependencies: () => (target) => target,
  Injectable: () => (target) => target,
  NotFoundException: class NotFoundException extends Error {},
}));
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { PaymentNotificationService } from './payment-notification.service';

describe('PaymentNotificationService.generate', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('creates due-today and ending-soon alerts using calendar dates', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'recurring-1',
            userId: 'user-1',
            name: 'Amazon',
            recipient: 'Amazon',
            amount: 12.99,
            status: 'ACTIVE',
            nextDueDate: new Date('2026-12-17T00:00:00.000Z'),
            endDate: new Date('2026-12-19T00:00:00.000Z'),
            reminderDaysBefore: 3,
            autoPay: true,
          },
        ]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate()).resolves.toEqual({ created: 2 });

    const rows = createMany.mock.calls[0][0].data;
    expect(rows.map((row) => row.type)).toEqual(['UPCOMING', 'ENDING']);
    expect(rows[0].message).toContain('is due today');
    expect(rows[1].message).toContain('ends in 2 days');
  });

  it('uses the Bangladesh calendar date for same-day reminders', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T21:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'gemini',
            userId: 'user-1',
            name: 'Gemini',
            recipient: 'Gemini',
            amount: 100,
            status: 'ACTIVE',
            nextDueDate: new Date('2026-12-18T00:00:00.000Z'),
            endDate: new Date('2026-12-19T00:00:00.000Z'),
            reminderDaysBefore: 3,
            autoPay: true,
          },
        ]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate()).resolves.toEqual({ created: 2 });

    const rows = createMany.mock.calls[0][0].data;
    expect(rows[0].message).toContain('is due today');
    expect(rows[1].message).toContain('ends in 1 day');
  });

  it('creates next-payment alerts only inside each schedule’s reminder window', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const schedule = (id, dueDate) => ({
      id,
      userId: 'user-1',
      name: id,
      recipient: id,
      amount: 12.99,
      status: 'ACTIVE',
      nextDueDate: new Date(dueDate),
      endDate: null,
      reminderDaysBefore: 3,
      autoPay: true,
    });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          schedule('due-in-three', '2026-12-20T00:00:00.000Z'),
          schedule('due-in-four', '2026-12-21T00:00:00.000Z'),
        ]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate()).resolves.toEqual({ created: 1 });

    const rows = createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(1);
    expect(rows[0].recurringPaymentId).toBe('due-in-three');
    expect(rows[0].message).toContain('is due in 3 days');
  });

  it('refreshes an existing reminder with the current days remaining', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T12:00:00.000Z'));
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'netflix',
            userId: 'user-1',
            name: 'Netflix',
            recipient: 'Netflix',
            amount: 12.99,
            status: 'ACTIVE',
            nextDueDate: new Date('2026-12-24T00:00:00.000Z'),
            endDate: null,
            reminderDaysBefore: 7,
            autoPay: true,
          },
        ]),
      },
      paymentNotification: {
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        updateMany,
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate()).resolves.toEqual({ created: 0 });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        recurringPaymentId: 'netflix',
        type: 'UPCOMING',
        dueDate: new Date('2026-12-24T00:00:00.000Z'),
      },
      data: {
        message:
          'Upcoming payment: Netflix (12.99 to Netflix) is due in 6 days (2026-12-24).',
      },
    });
  });

  it('creates shared alerts for the department manager and schedule owner', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 2 });
    const recurringPayment = {
      id: 'salary-1',
      userId: 'admin-1',
      name: 'Monthly salary',
      recipient: 'Employee One',
      amount: 1200,
      status: 'ACTIVE',
      nextDueDate: new Date('2026-12-17T00:00:00.000Z'),
      endDate: null,
      reminderDaysBefore: 3,
      autoPay: true,
      department: { managerId: 'manager-1' },
    };
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([recurringPayment]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate('manager-1')).resolves.toEqual({
      created: 2,
    });

    expect(prisma.recurringPayment.findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          {
            OR: [
              { status: 'ACTIVE' },
              {
                status: 'COMPLETED',
                endDate: { gte: new Date('2026-12-17T12:00:00.000Z') },
              },
            ],
          },
          {
            OR: [
              { userId: 'manager-1' },
              { department: { is: { managerId: 'manager-1' } } },
            ],
          },
        ],
      },
      include: { department: { select: { managerId: true } } },
    });
    expect(createMany.mock.calls[0][0].data.map((row) => row.userId)).toEqual([
      'admin-1',
      'manager-1',
    ]);
  });

  it('keeps schedule-ending reminders for schedules completed by their final payment', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'recurring-1',
            userId: 'user-1',
            name: 'Amazon',
            recipient: 'Amazon',
            amount: 12.99,
            status: 'COMPLETED',
            nextDueDate: new Date('2027-01-17T00:00:00.000Z'),
            endDate: new Date('2026-12-19T00:00:00.000Z'),
            reminderDaysBefore: 3,
            autoPay: true,
            department: null,
          },
        ]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await expect(service.generate()).resolves.toEqual({ created: 1 });

    const rows = createMany.mock.calls[0][0].data;
    expect(rows.map((row) => row.type)).toEqual(['ENDING']);
    expect(rows[0].message).toContain('ends in 2 days');
  });

  it('does not alert about a payment that falls after the service end date', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-17T12:00:00.000Z'));
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      recurringPayment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'prime',
            userId: 'user-1',
            name: 'Prime',
            recipient: 'Prime',
            amount: 150,
            status: 'ACTIVE',
            nextDueDate: new Date('2026-12-19T00:00:00.000Z'),
            endDate: new Date('2026-12-18T00:00:00.000Z'),
            reminderDaysBefore: 3,
            autoPay: true,
          },
        ]),
      },
      paymentNotification: {
        createMany,
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const service = new PaymentNotificationService(prisma);

    await service.generate();

    const rows = createMany.mock.calls[0][0].data;
    expect(rows.map((row) => row.type)).toEqual(['ENDING']);
  });

  it('clears unread reminders whose date has already passed', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T12:00:00.000Z'));
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const prisma = {
      recurringPayment: { findMany: jest.fn().mockResolvedValue([]) },
      paymentNotification: { createMany: jest.fn(), updateMany },
    };

    await new PaymentNotificationService(prisma).generate();

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        type: { in: ['UPCOMING', 'ENDING'] },
        isRead: false,
        dueDate: { lt: new Date('2026-12-19T00:00:00.000Z') },
      },
      data: { isRead: true },
    });
  });
});

describe('PaymentNotificationService.list', () => {
  it('includes the schedule needed to render actions for each reminder', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = new PaymentNotificationService({
      paymentNotification: { findMany },
    });

    await service.list('employee-1', {});

    expect(findMany).toHaveBeenCalledWith({
      where: { userId: 'employee-1' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        recurringPayment: {
          select: {
            id: true,
            name: true,
            amount: true,
            recipient: true,
            status: true,
            endDate: true,
            autoPay: true,
          },
        },
      },
    });
  });
});
