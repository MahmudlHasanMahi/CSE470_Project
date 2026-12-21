import {
  Injectable,
  Dependencies,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

  async listTransferTargets(userId, query = '') {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        departmentId: true,
        role: { select: { name: true } },
      },
    });

    const canSeePersonal = ['manager', 'org_admin'].includes(
      user?.role?.name,
    );
    const search = typeof query === 'string' ? query.trim() : '';

    const otherDepartmentWallets = {
      type: 'Department',
      departmentId: { not: null },
      ...(user?.departmentId
        ? { NOT: { departmentId: user.departmentId } }
        : {}),
    };

    const wallets = await this.prisma.wallet.findMany({
      where: {
        status: 'active',
        ...(canSeePersonal
          ? {
              OR: [
                { type: 'Personal', userId: { not: userId } },
                otherDepartmentWallets,
              ],
            }
          : otherDepartmentWallets),
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { id: { contains: search, mode: 'insensitive' } },
                    {
                      department: {
                        is: {
                          name: { contains: search, mode: 'insensitive' },
                        },
                      },
                    },
                    {
                      user: {
                        is: { name: { contains: search, mode: 'insensitive' } },
                      },
                    },
                    {
                      user: {
                        is: {
                          email: { contains: search, mode: 'insensitive' },
                        },
                      },
                    },
                  ],
                },
              ],
            }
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
        user: { select: { name: true, email: true } },
      },
      orderBy: { name: 'asc' },
      take: search ? 20 : 5,
    });

    return wallets.map((wallet) => ({
      id: wallet.id,
      name: wallet.name,
      type: wallet.type,
      status: wallet.status,
      currency: wallet.currency,
      departmentId: wallet.departmentId,
      department: wallet.department?.name ?? null,
      ownerName: wallet.user?.name ?? null,
      ownerEmail: wallet.user?.email ?? null,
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

  async createWallet(userId, body) {
    const creator = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        departmentId: true,
        role: { select: { name: true } },
      },
    });
    if (!creator || !['manager', 'org_admin'].includes(creator.role?.name)) {
      throw new ForbiddenException('Only managers can create wallets');
    }

    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    if (!name) throw new BadRequestException('name is required');

    const type = body?.type ?? 'Personal';
    if (!['Personal', 'Department'].includes(type)) {
      throw new BadRequestException('type must be Personal or Department');
    }

    let departmentId = null;
    if (type === 'Department') {
      if (!creator.departmentId) {
        throw new BadRequestException(
          'You must belong to a department to create a departmental wallet',
        );
      }
      departmentId = creator.departmentId;
    }

    const parseAmount = (value, field) => {
      if (value === undefined || value === null || value === '') return null;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) {
        throw new BadRequestException(`${field} must be a non-negative number`);
      }
      return new Prisma.Decimal(n);
    };

    const balance =
      parseAmount(
        body?.initialBalance ?? body?.balance ?? 0,
        'initialBalance',
      ) ?? new Prisma.Decimal(0);

    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.create({
        data: {
          name,
          type,
          userId,
          departmentId,
          balance,
          status: 'active',
          currency: 'BDT',
        },
        select: {
          id: true,
          name: true,
          type: true,
          userId: true,
          departmentId: true,
          balance: true,
          currency: true,
          status: true,
          perTransactionLimit: true,
          dailyLimit: true,
          monthlyLimit: true,
          createdAt: true,
        },
      });

      return wallet;
    });
  }

  async bulkFreezeMemberships(userId, rawWalletIds, frozen = true) {
    if (!Array.isArray(rawWalletIds)) {
      throw new BadRequestException('walletIds must be an array');
    }
    const walletIds = [
      ...new Set(
        rawWalletIds
          .filter((id) => typeof id === 'string' && id.trim())
          .map((id) => id.trim()),
      ),
    ];
    if (walletIds.length === 0) {
      throw new BadRequestException('walletIds must contain at least one wallet');
    }
    if (typeof frozen !== 'boolean') {
      throw new BadRequestException('frozen must be a boolean');
    }

    for (const id of walletIds) {
      await this.assertCanManageWallet(userId, id);
    }

    // Freeze/unfreeze memberships only — the wallet itself stays active.
    const { count } = await this.prisma.walletMember.updateMany({
      where: {
        walletId: { in: walletIds },
        status: 'active',
      },
      data: { canSpend: !frozen },
    });

    return {
      updated: count,
      frozen,
      canSpend: !frozen,
      walletIds,
    };
  }

  // Only the wallet owner or an active member of the wallet may top it up.
  async assertWalletAssociation(userId, wallet) {
    if (wallet.userId === userId) return;

    const membership = await this.prisma.walletMember.findFirst({
      where: { walletId: wallet.id, userId, status: 'active' },
      select: { id: true },
    });

    if (!membership) {
      throw new ForbiddenException(
        'Only the wallet owner or a wallet member can top up this wallet',
      );
    }
  }

  async topUp(userId, walletId, rawAmount) {
    const amountNumber = Number(rawAmount);
    if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
      throw new BadRequestException('amount must be a positive number');
    }
    const amount = new Prisma.Decimal(amountNumber);

    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      select: { id: true, status: true, userId: true },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    await this.assertWalletAssociation(userId, wallet);

    if (wallet.status !== 'active') {
      throw new BadRequestException('Wallet is not active');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.wallet.update({
        where: { id: walletId },
        data: { balance: { increment: amount } },
        select: {
          id: true,
          name: true,
          balance: true,
          currency: true,
          status: true,
        },
      });

      await tx.txn.create({
        data: {
          reference: `TOP-${Date.now()}-${Math.floor(Math.random() * 9000) + 1000}`,
          type: 'deposit',
          amount,
          status: 'posted',
          paymentMethod: 'WALLET',
          destinationWalletId: walletId,
          description: 'Wallet top-up',
          createdBy: userId,
        },
      });

      return updated;
    });
  }

  async assertCanManageWallet(userId, walletId) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        departmentId: true,
        role: { select: { name: true } },
      },
    });
    if (!user || !['manager', 'org_admin'].includes(user.role?.name)) {
      throw new ForbiddenException('Only managers can manage wallet members');
    }

    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      select: {
        id: true,
        type: true,
        userId: true,
        departmentId: true,
        department: { select: { name: true } },
      },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    const isOrgAdmin = user.role.name === 'org_admin';
    const allowed =
      isOrgAdmin ||
      wallet.userId === userId ||
      (wallet.departmentId && wallet.departmentId === user.departmentId);
    if (!allowed) {
      throw new ForbiddenException(
        'You can only manage members of wallets in your department',
      );
    }

    return { user, wallet };
  }

  parseOptionalAmount(value, field) {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) {
      throw new BadRequestException(`${field} must be a non-negative number`);
    }
    return new Prisma.Decimal(n);
  }

  async monthlySpendByUser(walletId, userIds) {
    const { start, end } = dhakaMonthRange();
    const rows = await this.prisma.txn.groupBy({
      by: ['createdBy'],
      where: {
        sourceWalletId: walletId,
        createdBy: { in: userIds },
        status: { in: ['posted', 'pending_approval'] },
        occurredAt: { gte: start, lt: end },
      },
      _sum: { amount: true },
    });
    return new Map(
      rows.map((r) => [r.createdBy, Number(r._sum.amount ?? 0)]),
    );
  }

  async getWalletMembers(userId, walletId) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { id: walletId },
      select: {
        id: true,
        userId: true,
        user: { select: { id: true, name: true, email: true } },
        department: { select: { name: true } },
        members: {
          where: { status: 'active' },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            userId: true,
            canSpend: true,
            status: true,
            perTransactionLimit: true,
            dailyLimit: true,
            monthlyLimit: true,
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');

    await this.assertWalletAssociation(userId, wallet);

    const department = wallet.department?.name ?? null;
    const userIds = [
      ...(wallet.user ? [wallet.user.id] : []),
      ...wallet.members.map((m) => m.userId),
    ];
    const spendByUser = await this.monthlySpendByUser(walletId, userIds);

    const rows = [];
    if (wallet.user) {
      rows.push({
        id: `owner-${wallet.user.id}`,
        userId: wallet.user.id,
        name: wallet.user.name,
        email: wallet.user.email,
        role: 'Owner',
        canSpend: true,
        status: 'active',
        perTransactionLimit: null,
        dailyLimit: null,
        monthlyLimit: null,
        monthlyUsed: spendByUser.get(wallet.user.id) ?? 0,
        department,
      });
    }

    for (const member of wallet.members) {
      if (member.userId === wallet.userId) continue;
      rows.push({
        id: member.id,
        userId: member.userId,
        name: member.user.name,
        email: member.user.email,
        role: 'Member',
        canSpend: member.canSpend,
        status: member.status,
        perTransactionLimit: member.perTransactionLimit,
        dailyLimit: member.dailyLimit,
        monthlyLimit: member.monthlyLimit,
        monthlyUsed: spendByUser.get(member.userId) ?? 0,
        department,
      });
    }

    return rows;
  }

  async addWalletMember(userId, walletId, body) {
    const { user: manager, wallet } = await this.assertCanManageWallet(
      userId,
      walletId,
    );

    if (wallet.type !== 'Department') {
      throw new BadRequestException(
        'Members can only be added to departmental wallets',
      );
    }

    const memberUserId =
      typeof body?.userId === 'string' ? body.userId.trim() : '';
    if (!memberUserId) throw new BadRequestException('userId is required');

    const target = await this.prisma.user.findUnique({
      where: { id: memberUserId },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        departmentId: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
      },
    });
    if (!target || target.status !== 'active') {
      throw new NotFoundException('Employee not found');
    }
    if (wallet.userId === memberUserId) {
      throw new BadRequestException('Wallet owner is already a member');
    }

    const isOrgAdmin = manager.role.name === 'org_admin';
    if (!isOrgAdmin) {
      if (!manager.departmentId || target.departmentId !== manager.departmentId) {
        throw new ForbiddenException(
          'You can only add employees from your department',
        );
      }
    }

    const monthlyLimit = this.parseOptionalAmount(
      body?.monthlyLimit,
      'monthlyLimit',
    );
    const dailyLimit = this.parseOptionalAmount(body?.dailyLimit, 'dailyLimit');
    const perTransactionLimit = this.parseOptionalAmount(
      body?.perTxnLimit ?? body?.perTransactionLimit,
      'perTxnLimit',
    );

    const member = await this.prisma.walletMember.upsert({
      where: { walletId_userId: { walletId, userId: memberUserId } },
      update: {
        status: 'active',
        canSpend: true,
        monthlyLimit,
        dailyLimit,
        perTransactionLimit,
      },
      create: {
        walletId,
        userId: memberUserId,
        status: 'active',
        canSpend: true,
        monthlyLimit,
        dailyLimit,
        perTransactionLimit,
      },
      select: {
        id: true,
        userId: true,
        canSpend: true,
        status: true,
        perTransactionLimit: true,
        dailyLimit: true,
        monthlyLimit: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });

    return {
      id: member.id,
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      role: 'Member',
      canSpend: member.canSpend,
      status: member.status,
      perTransactionLimit: member.perTransactionLimit,
      dailyLimit: member.dailyLimit,
      monthlyLimit: member.monthlyLimit,
      monthlyUsed: 0,
      department: target.department?.name ?? wallet.department?.name ?? null,
    };
  }

  async updateWalletMember(userId, walletId, memberId, body) {
    const { wallet } = await this.assertCanManageWallet(userId, walletId);

    const existing = await this.prisma.walletMember.findFirst({
      where: { id: memberId, walletId },
      select: { id: true, userId: true },
    });
    if (!existing) throw new NotFoundException('Wallet member not found');

    const data = {};
    if (typeof body?.canSpend === 'boolean') data.canSpend = body.canSpend;
    if (body?.status === 'active' || body?.status === 'inactive') {
      data.status = body.status;
    }
    if (body && 'monthlyLimit' in body) {
      data.monthlyLimit = this.parseOptionalAmount(
        body.monthlyLimit,
        'monthlyLimit',
      );
    }
    if (body && 'dailyLimit' in body) {
      data.dailyLimit = this.parseOptionalAmount(body.dailyLimit, 'dailyLimit');
    }
    if (body && ('perTxnLimit' in body || 'perTransactionLimit' in body)) {
      data.perTransactionLimit = this.parseOptionalAmount(
        body.perTxnLimit ?? body.perTransactionLimit,
        'perTxnLimit',
      );
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('No valid changes provided');
    }

    const updated = await this.prisma.walletMember.update({
      where: { id: memberId },
      data,
      select: {
        id: true,
        userId: true,
        canSpend: true,
        status: true,
        perTransactionLimit: true,
        dailyLimit: true,
        monthlyLimit: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            department: { select: { name: true } },
          },
        },
      },
    });

    const spendByUser = await this.monthlySpendByUser(walletId, [
      updated.userId,
    ]);

    return {
      id: updated.id,
      userId: updated.userId,
      name: updated.user.name,
      email: updated.user.email,
      role: 'Member',
      canSpend: updated.canSpend,
      status: updated.status,
      perTransactionLimit: updated.perTransactionLimit,
      dailyLimit: updated.dailyLimit,
      monthlyLimit: updated.monthlyLimit,
      monthlyUsed: spendByUser.get(updated.userId) ?? 0,
      department:
        updated.user.department?.name ?? wallet.department?.name ?? null,
    };
  }

  async bulkFreezeWalletMembers(userId, walletId, body) {
    await this.assertCanManageWallet(userId, walletId);

    const frozen = body?.frozen ?? true;
    if (typeof frozen !== 'boolean') {
      throw new BadRequestException('frozen must be a boolean');
    }

    let memberIds = null;
    if (body && 'memberIds' in body) {
      if (!Array.isArray(body.memberIds)) {
        throw new BadRequestException('memberIds must be an array');
      }
      memberIds = [
        ...new Set(
          body.memberIds
            .filter((id) => typeof id === 'string' && id.trim())
            .map((id) => id.trim()),
        ),
      ];
      if (memberIds.length === 0) {
        throw new BadRequestException(
          'memberIds must contain at least one member',
        );
      }
      const found = await this.prisma.walletMember.findMany({
        where: { walletId, id: { in: memberIds } },
        select: { id: true },
      });
      if (found.length !== memberIds.length) {
        throw new NotFoundException(
          'One or more wallet members were not found in this wallet',
        );
      }
    }

    // Only the membership spending flag changes; membership and wallet status
    // stay untouched so the user can be unfrozen later.
    const { count } = await this.prisma.walletMember.updateMany({
      where: {
        walletId,
        status: 'active',
        ...(memberIds ? { id: { in: memberIds } } : {}),
      },
      data: { canSpend: !frozen },
    });

    return {
      updated: count,
      frozen,
      canSpend: !frozen,
      memberIds,
    };
  }

  async adjustWalletMemberLimits(userId, walletId, body) {
    await this.assertCanManageWallet(userId, walletId);

    const rawPercent = body?.percent ?? body?.percentage;
    const percent = Number(rawPercent);
    if (!Number.isFinite(percent) || percent === 0) {
      throw new BadRequestException('percent must be a non-zero number');
    }
    if (percent <= -100 || percent > 1000) {
      throw new BadRequestException(
        'percent must be greater than -100 and at most 1000',
      );
    }

    const rawMemberIds = body?.memberIds;
    if (!Array.isArray(rawMemberIds)) {
      throw new BadRequestException('memberIds must be an array');
    }
    const memberIds = [
      ...new Set(
        rawMemberIds
          .filter((id) => typeof id === 'string' && id.trim())
          .map((id) => id.trim()),
      ),
    ];
    if (memberIds.length === 0) {
      throw new BadRequestException(
        'memberIds must contain at least one member',
      );
    }

    const members = await this.prisma.walletMember.findMany({
      where: { walletId, id: { in: memberIds } },
      select: {
        id: true,
        monthlyLimit: true,
        user: { select: { name: true } },
      },
    });
    if (members.length !== memberIds.length) {
      throw new NotFoundException(
        'One or more wallet members were not found in this wallet',
      );
    }

    const updates = [];
    const skipped = [];
    for (const member of members) {
      if (!member.monthlyLimit || Number(member.monthlyLimit) <= 0) {
        skipped.push({
          id: member.id,
          name: member.user.name,
          reason: 'No monthly limit set',
        });
        continue;
      }
      const current = Number(member.monthlyLimit);
      const next = Math.max(1, Math.round(current * (1 + percent / 100)));
      updates.push({
        id: member.id,
        name: member.user.name,
        previousLimit: current,
        monthlyLimit: next,
      });
    }

    if (updates.length > 0) {
      await this.prisma.$transaction(
        updates.map((u) =>
          this.prisma.walletMember.update({
            where: { id: u.id },
            data: { monthlyLimit: new Prisma.Decimal(u.monthlyLimit) },
          }),
        ),
      );
    }

    return {
      updated: updates.length,
      percent,
      skipped,
      updates,
    };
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
