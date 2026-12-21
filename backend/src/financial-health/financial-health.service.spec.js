import { Prisma } from '@prisma/client';
import { FinancialHealthService } from './financial-health.service';

describe('financial-health analysis wallet scope', () => {
  test('includes categorized expenses and balances from every owned personal wallet', async () => {
    const walletsService = {
      findForUser: jest.fn().mockResolvedValue([
        {
          id: 'personal-1',
          name: 'Primary wallet',
          userId: 'user-1',
          departmentId: null,
          balance: new Prisma.Decimal(500),
          currency: 'BDT',
          status: 'active',
        },
        {
          id: 'personal-2',
          name: 'Secondary wallet',
          userId: 'user-1',
          departmentId: null,
          balance: new Prisma.Decimal(1500),
          currency: 'BDT',
          status: 'active',
        },
        {
          id: 'department-wallet',
          name: 'Department wallet',
          userId: null,
          departmentId: 'department-1',
          balance: new Prisma.Decimal(10000),
          currency: 'BDT',
          status: 'active',
          membership: { canSpend: true },
        },
      ]),
    };
    const prisma = {
      txn: {
        findMany: jest.fn().mockResolvedValue([
          {
            type: 'expense',
            amount: new Prisma.Decimal(30),
            status: 'posted',
            recurringPaymentId: null,
            categoryId: 'food-category',
            category: {
              id: 'food-category',
              name: 'Food',
              color: '#7743DB',
            },
            occurredAt: new Date('2026-12-10T12:00:00+06:00'),
            sourceWalletId: 'personal-2',
            destinationWalletId: null,
            createdBy: 'user-1',
            isManual: false,
            sourceWallet: { userId: 'user-1', departmentId: null },
            destinationWallet: null,
          },
        ]),
      },
    };
    const service = new FinancialHealthService(
      prisma,
      walletsService,
      {},
    );

    const result = await service.getAnalysis('user-1', '2026-12');

    expect(prisma.txn.findMany.mock.calls[0][0].where.AND[0].OR).toEqual(
      expect.arrayContaining([
        { sourceWalletId: 'personal-1' },
        { destinationWalletId: 'personal-1' },
        { sourceWalletId: 'personal-2' },
        { destinationWalletId: 'personal-2' },
        { createdBy: 'user-1', isManual: true },
      ]),
    );
    expect(result.analysis.categories).toContainEqual(
      expect.objectContaining({
        categoryId: 'food-category',
        name: 'Food',
        amount: 3000,
      }),
    );
    expect(result.balance).toBe(200000);
    expect(result.wallets.personal).toMatchObject({
      name: 'All personal wallets',
      balance: 2000,
    });
    expect(result.wallets.departmental).toHaveLength(1);
  });
});
