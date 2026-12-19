import {
  Injectable,
  Dependencies,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

function dhakaMonthRange() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = Number(parts.find((p) => p.type === 'year').value);
  const month = Number(parts.find((p) => p.type === 'month').value);
  return {
    start: new Date(Date.UTC(year, month - 1, 1, -6, 0, 0, 0)),
    end: new Date(Date.UTC(year, month, 1, -6, 0, 0, 0)),
  };
}

@Injectable()
@Dependencies(PrismaService)
export class WalletsService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async findForUser(userId) {
    const wallets = await this.prisma.wallet.findMany({
      where: {
        OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
      },
      include: {
        department: { select: { id: true, name: true } },
        members: {
          where: { userId },
          select: {
            status: true,
            canSpend: true,
            perTransactionLimit: true,
            dailyLimit: true,
            monthlyLimit: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    const walletIds = wallets.map((w) => w.id);
    let walletSpend = [];
    let memberSpend = [];

    if (walletIds.length) {
      const { start, end } = dhakaMonthRange();
      const base = {
        sourceWalletId: { in: walletIds },
        status: { in: ['posted', 'pending_approval'] },
        occurredAt: { gte: start, lt: end },
      };

      [walletSpend, memberSpend] = await Promise.all([
        this.prisma.txn.groupBy({
          by: ['sourceWalletId'],
          where: base,
          _sum: { amount: true },
        }),
        this.prisma.txn.groupBy({
          by: ['sourceWalletId'],
          where: { ...base, createdBy: userId },
          _sum: { amount: true },
        }),
      ]);
    }

    const toMap = (rows) =>
      new Map(rows.map((r) => [r.sourceWalletId, r._sum.amount ?? 0]));
    const walletSpendByWallet = toMap(walletSpend);
    const memberSpendByWallet = toMap(memberSpend);

    return wallets.map(({ members, department, ...wallet }) => {
      const isOwner = wallet.userId === userId;
      return {
        ...wallet,
        // Wallet-level limits and spend are only for the owner's own wallet.
        // Members only see their own membership limits.
        ...(isOwner
          ? {}
          : {
              perTransactionLimit: null,
              dailyLimit: null,
              monthlyLimit: null,
            }),
        canViewWalletLimits: isOwner,
        department: department?.name ?? null,
        membership: members[0] ?? null,
        spentThisMonth: isOwner
          ? (walletSpendByWallet.get(wallet.id) ?? 0)
          : null,
        memberSpentThisMonth: memberSpendByWallet.get(wallet.id) ?? 0,
      };
    });
  }

  async listTransferTargets(userId) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { departmentId: true },
    });

    const wallets = await this.prisma.wallet.findMany({
      where: {
        status: 'active',
        type: 'Department',
        departmentId: { not: null },
        ...(user?.departmentId
          ? { NOT: { departmentId: user.departmentId } }
          : {}),
      },
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
        currency: true,
        departmentId: true,
        department: { select: { name: true } },
      },
      orderBy: { name: 'asc' },
    });

    return wallets.map((wallet) => ({
      id: wallet.id,
      name: wallet.name,
      type: wallet.type,
      status: wallet.status,
      currency: wallet.currency,
      departmentId: wallet.departmentId,
      department: wallet.department?.name ?? null,
    }));
  }

  async assertCanAccess(userId, walletId) {
    const wallet = await this.prisma.wallet.findFirst({
      where: {
        id: walletId,
        OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
      },
      select: { id: true },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');
  }
  async getWalletById(userId, walletId) {
    const wallet = await this.prisma.wallet.findFirst({
      where: {
        id: walletId,
        OR: [{ userId }, { members: { some: { userId, status: 'active' } } }],
      },
      select: {
        id: true,
        name: true,
        type: true,
        status: true,
      },
    });

    if (!wallet) throw new NotFoundException('Wallet not found');
    return wallet;
  }
  async createExternalAccount(userId, body) {
    // await this.assertCanAccess(userId);

    const { label, method, providerName, accountHolder, accountLast4 } = body;

    if (!providerName || !accountHolder) {
      throw new BadRequestException(
        'label, providerName and accountHolder are required',
      );
    }
    if (!['bank', 'mobile_wallet'].includes(method)) {
      throw new BadRequestException('method must be "bank" or "mobile_wallet"');
    }
    if (!/^\d{4}$/.test(accountLast4 ?? '')) {
      throw new BadRequestException('accountLast4 must be exactly 4 digits');
    }

    return this.prisma.externalAccount.create({
      data: {
        label,
        method,
        providerName,
        accountHolder,
        accountLast4,
      },
      select: {
        id: true,
        label: true,
        method: true,
        providerName: true,
        accountHolder: true,
        accountLast4: true,
        status: true,
        createdAt: true,
      },
    });
  }
  async getExternalAccountById(userId, accountId) {
    const account = await this.prisma.externalAccount.findFirst({
      where: {
        id: accountId,
      },
      select: {
        id: true,
        walletId: true,
        label: true,
        method: true,
        providerName: true,
        accountHolder: true,
        accountLast4: true,
        status: true,
        createdAt: true,
      },
    });

    if (!account) throw new NotFoundException('External account not found');
    return account;
  }
}
