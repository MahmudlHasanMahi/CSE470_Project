import { Prisma } from '@prisma/client';
import { SharedExpensesService } from './shared-expenses.service';

function createService() {
  const wallets = {
    debtor: {
      id: 'debtor-wallet',
      userId: 'debtor',
      balance: new Prisma.Decimal(100),
      departmentId: null,
      status: 'active',
    },
    creditor: {
      id: 'creditor-wallet',
      userId: 'creditor',
      balance: new Prisma.Decimal(10),
      departmentId: null,
      status: 'active',
    },
    payer: {
      id: 'payer-wallet',
      userId: 'payer',
      balance: new Prisma.Decimal(3000),
      departmentId: null,
      status: 'active',
    },
  };
  const tx = {
    sharedExpense: {
      create: jest.fn(({ data }) =>
        Promise.resolve({ id: 'shared-expense-1', ...data }),
      ),
      findUnique: jest.fn().mockResolvedValue({
        id: 'shared-expense-1',
        paidById: 'payer',
        totalAmount: new Prisma.Decimal(2200),
        paidBy: { id: 'payer', name: 'Payer' },
        entries: [
          {
            debtorId: 'debtor',
            amount: new Prisma.Decimal(500),
            debtor: { id: 'debtor', name: 'Debtor' },
          },
          {
            debtorId: 'creditor',
            amount: new Prisma.Decimal(500),
            debtor: { id: 'creditor', name: 'Creditor' },
          },
        ],
      }),
    },
    iouEntry: {
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      findMany: jest.fn().mockResolvedValue([
        {
          creditorId: 'creditor',
          debtorId: 'debtor',
          amount: new Prisma.Decimal(90),
          status: 'open',
        },
      ]),
    },
    iouSettlement: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(({ data }) =>
        Promise.resolve({
          id: 'settlement-1',
          ...data,
          amount: data.amount,
        }),
      ),
    },
    iouSettlementNotification: {
      create: jest.fn().mockResolvedValue({ id: 'notification-1' }),
    },
    wallet: {
      findFirst: jest.fn(({ where }) =>
        Promise.resolve(
          where.id
            ? wallets[where.userId]?.id === where.id
              ? wallets[where.userId]
              : null
            : wallets[where.userId],
        ),
      ),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    txn: {
      create: jest.fn().mockResolvedValue({ id: 'txn-1' }),
    },
  };
  const iouSettlementNotification = {
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    findFirst: jest.fn().mockResolvedValue({ id: 'notification-1' }),
    update: jest.fn().mockResolvedValue({ id: 'notification-1', isRead: true }),
    updateMany: jest.fn().mockResolvedValue({ count: 0 }),
  };
  const prisma = {
    $transaction: jest.fn((callback) => callback(tx)),
    iouSettlementNotification,
    user: {
      findMany: jest.fn(({ where }) =>
        Promise.resolve((where.id?.in || []).map((id) => ({ id }))),
      ),
    },
  };
  const transactionsService = {
    findLimitViolations: jest.fn().mockResolvedValue([]),
  };
  return {
    service: new SharedExpensesService(prisma, transactionsService),
    iouSettlementNotification,
    tx,
  };
}

describe('shared-expenses creation service', () => {
  const body = {
    title: 'Dinner',
    totalAmount: '2200.00',
    walletId: 'payer-wallet',
    participantIds: ['debtor', 'creditor'],
    splitMethod: 'custom',
    customAmounts: {
      payer: '1200.00',
      debtor: '500.00',
      creditor: '500.00',
    },
    expenseDate: '2026-12-21',
  };

  test('debits the payer wallet, records the full expense, and creates IOUs atomically', async () => {
    const { service, tx } = createService();

    await service.createSharedExpense('payer', body);

    expect(tx.wallet.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'payer-wallet',
        userId: 'payer',
        status: 'active',
        balance: { gte: new Prisma.Decimal(2200) },
      },
      data: { balance: { decrement: new Prisma.Decimal(2200) } },
    });
    expect(tx.txn.create.mock.calls[0][0].data).toMatchObject({
      type: 'expense',
      amount: new Prisma.Decimal(2200),
      status: 'posted',
      paymentMethod: 'WALLET',
      sourceWalletId: 'payer-wallet',
      description: 'Dinner',
      createdBy: 'payer',
    });
    expect(tx.iouEntry.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          creditorId: 'payer',
          debtorId: 'debtor',
          amount: new Prisma.Decimal(500),
          kind: 'shared_expense',
        }),
        expect.objectContaining({
          creditorId: 'payer',
          debtorId: 'creditor',
          amount: new Prisma.Decimal(500),
          kind: 'shared_expense',
        }),
      ]),
    });
  });

  test('does not create the shared expense when the wallet cannot cover it', async () => {
    const { service, tx } = createService();
    tx.wallet.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.createSharedExpense('payer', body)).rejects.toThrow(
      'Insufficient wallet balance',
    );

    expect(tx.txn.create).not.toHaveBeenCalled();
    expect(tx.sharedExpense.create).not.toHaveBeenCalled();
    expect(tx.iouEntry.createMany).not.toHaveBeenCalled();
  });

  test("does not allow charging another user's wallet", async () => {
    const { service, tx } = createService();

    await expect(
      service.createSharedExpense('payer', {
        ...body,
        walletId: 'creditor-wallet',
      }),
    ).rejects.toThrow('An active personal wallet is required');

    expect(tx.wallet.updateMany).not.toHaveBeenCalled();
    expect(tx.txn.create).not.toHaveBeenCalled();
  });

  test('uses the first active personal wallet when older clients omit walletId', async () => {
    const { service, tx } = createService();
    const legacyBody = { ...body };
    delete legacyBody.walletId;

    await service.createSharedExpense('payer', legacyBody);

    expect(tx.wallet.findFirst).toHaveBeenCalledWith({
      where: {
        userId: 'payer',
        departmentId: null,
        status: 'active',
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: { id: true },
    });
    expect(tx.txn.create.mock.calls[0][0].data.sourceWalletId).toBe(
      'payer-wallet',
    );
  });
});

describe('shared-expenses settlement service', () => {
  test('manual payment by the debtor updates both wallets and records cash expense', async () => {
    const { service, tx } = createService();

    const settlement = await service.settleBalance('debtor', 'creditor', {
      method: 'manual',
      amount: '30.00',
      walletId: 'debtor-wallet',
    });

    expect(tx.wallet.updateMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({ id: 'debtor-wallet', userId: 'debtor' }),
        data: { balance: { decrement: expect.any(Prisma.Decimal) } },
      }),
    );
    expect(tx.wallet.updateMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'creditor-wallet',
          userId: 'creditor',
        }),
        data: { balance: { increment: expect.any(Prisma.Decimal) } },
      }),
    );
    expect(tx.txn.create.mock.calls[0][0].data).toMatchObject({
      type: 'settlement',
      paymentMethod: 'CASH',
      sourceWalletId: 'debtor-wallet',
      destinationWalletId: 'creditor-wallet',
      createdBy: 'debtor',
    });
    expect(settlement).toMatchObject({
      fromUserId: 'debtor',
      toUserId: 'creditor',
      method: 'manual',
      txnId: 'txn-1',
      amount: 30,
    });
  });

  test('manual receipt recorded by the creditor debits the debtor wallet', async () => {
    const { service, tx } = createService();

    await service.settleBalance('creditor', 'debtor', {
      method: 'manual',
      amount: '30.00',
      walletId: 'creditor-wallet',
    });

    expect(tx.txn.create.mock.calls[0][0].data).toMatchObject({
      paymentMethod: 'CASH',
      sourceWalletId: 'debtor-wallet',
      destinationWalletId: 'creditor-wallet',
      createdBy: 'debtor',
    });
  });

  test('wallet payment remains debtor-only and is recorded as a wallet expense', async () => {
    const { service, tx } = createService();

    await service.settleBalance('debtor', 'creditor', {
      method: 'wallet',
      amount: '30.00',
      walletId: 'debtor-wallet',
    });

    expect(tx.txn.create.mock.calls[0][0].data).toMatchObject({
      type: 'settlement',
      paymentMethod: 'WALLET',
      sourceWalletId: 'debtor-wallet',
      destinationWalletId: 'creditor-wallet',
      createdBy: 'debtor',
    });
    expect(tx.iouSettlementNotification.create).toHaveBeenCalledWith({
      data: { userId: 'creditor', settlementId: 'settlement-1' },
    });
  });

  test('manual settlements do not create wallet payment notifications', async () => {
    const { service, tx } = createService();

    await service.settleBalance('debtor', 'creditor', {
      method: 'manual',
      amount: '30.00',
      walletId: 'debtor-wallet',
    });

    expect(tx.iouSettlementNotification.create).not.toHaveBeenCalled();
  });

  test("lists only the current user's IOU notifications", async () => {
    const { service, iouSettlementNotification } = createService();

    await service.listSettlementNotifications('recipient');

    expect(iouSettlementNotification.findMany).toHaveBeenCalledWith({
      where: { userId: 'recipient' },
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
  });

  test("counts and marks only the current user's unread IOU notifications", async () => {
    const { service, iouSettlementNotification } = createService();

    await service.settlementNotificationUnreadCount('recipient');
    await service.markSettlementNotificationRead(
      'recipient',
      'notification-1',
    );
    await service.markAllSettlementNotificationsRead('recipient');

    expect(iouSettlementNotification.count).toHaveBeenCalledWith({
      where: { userId: 'recipient', isRead: false },
    });
    expect(iouSettlementNotification.findFirst).toHaveBeenCalledWith({
      where: { id: 'notification-1', userId: 'recipient' },
    });
    expect(iouSettlementNotification.update).toHaveBeenCalledWith({
      where: { id: 'notification-1' },
      data: { isRead: true },
    });
    expect(iouSettlementNotification.updateMany).toHaveBeenCalledWith({
      where: { userId: 'recipient', isRead: false },
      data: { isRead: true },
    });
  });
});
