jest.mock('@nestjs/common', () => ({
  BadRequestException: class BadRequestException extends Error {},
  Dependencies: () => (target) => target,
  ForbiddenException: class ForbiddenException extends Error {},
  Injectable: () => (target) => target,
  NotFoundException: class NotFoundException extends Error {},
}));
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { LedgerService } from './ledger.service';

const makePrisma = ({
  permissions,
  roleName = 'employee',
  departmentId = null,
  department,
  assignedDepartment,
} = {}) => ({
  user: {
    findUnique: jest.fn().mockResolvedValue({
      departmentId,
      role: { name: roleName, permissions: permissions || [] },
    }),
  },
  department: {
    findUnique: jest.fn().mockImplementation(({ where }) =>
      Promise.resolve(
        where.managerId ? department || null : assignedDepartment || null,
      ),
    ),
  },
  ledgerEntry: {
    create: jest.fn().mockResolvedValue({}),
    findMany: jest.fn().mockResolvedValue([]),
    count: jest.fn().mockResolvedValue(0),
    aggregate: jest.fn().mockResolvedValue({ _sum: { amount: null } }),
  },
  txn: { findMany: jest.fn().mockResolvedValue([]) },
});

describe('LedgerService manual recording', () => {
  it('prevents employees from recording or importing ledger entries', async () => {
    const prisma = makePrisma({ roleName: 'employee' });
    const service = new LedgerService(prisma);

    await expect(
      service.create('employee-1', {
        amount: 5000,
        direction: 'IN',
        paymentMethod: 'CASH',
        occurredAt: new Date().toISOString(),
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.importCsv('employee-1', { csv: '', fileName: 'ledger.csv' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.ledgerEntry.create).not.toHaveBeenCalled();
  });

  it('allows managers to record ledger entries', async () => {
    const prisma = makePrisma({ roleName: 'manager' });
    const service = new LedgerService(prisma);

    await service.create('manager-1', {
      amount: 5000,
      direction: 'OUT',
      paymentMethod: 'WALLET',
      occurredAt: new Date().toISOString(),
    });

    expect(prisma.ledgerEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'manager-1', source: 'MANUAL' }),
      }),
    );
  });
});

describe('LedgerService.listTeam', () => {
  it('limits department managers to ledger entries from departments they manage', async () => {
    const prisma = makePrisma({
      permissions: ['ledger:read:department'],
      department: { id: 'department-1', name: 'Engineering' },
    });
    const service = new LedgerService(prisma);

    const result = await service.listTeam('manager-1', {});

    expect(result.scope).toBe('department');
    expect(result.departmentName).toBe('Engineering');
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { user: { is: { departmentId: 'department-1' } } },
      }),
    );
  });

  it('allows organization-wide entries only with the organization permission', async () => {
    const prisma = makePrisma({
      permissions: ['ledger:read:organization'],
    });
    const service = new LedgerService(prisma);

    const result = await service.listTeam('admin-1', {});

    expect(result.scope).toBe('organization');
    expect(prisma.department.findUnique).not.toHaveBeenCalled();
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it('allows organization admins using the established role name', async () => {
    const prisma = makePrisma({ roleName: 'org_admin' });
    const service = new LedgerService(prisma);

    const result = await service.listTeam('admin-1', {});

    expect(result.scope).toBe('organization');
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
  });

  it('limits department managers with established roles to their assigned department', async () => {
    const prisma = makePrisma({
      roleName: 'dept_admin',
      departmentId: 'department-1',
      assignedDepartment: { id: 'department-1', name: 'Marketing' },
    });
    const service = new LedgerService(prisma);

    const result = await service.listTeam('manager-1', {});

    expect(result.scope).toBe('department');
    expect(result.departmentName).toBe('Marketing');
    expect(prisma.ledgerEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { user: { is: { departmentId: 'department-1' } } },
      }),
    );
  });

  it('denies team ledger access without an explicit ledger permission', async () => {
    const prisma = makePrisma({ permissions: ['transaction:read'] });
    const service = new LedgerService(prisma);

    await expect(service.listTeam('employee-1', {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.ledgerEntry.findMany).not.toHaveBeenCalled();
  });

  it('denies department access when the manager has no managed department', async () => {
    const prisma = makePrisma({
      permissions: ['ledger:read:department'],
    });
    const service = new LedgerService(prisma);

    await expect(service.listTeam('manager-1', {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.ledgerEntry.findMany).not.toHaveBeenCalled();
  });
});


describe('LedgerService.sendPayment', () => {
  const build = ({ debited = 1 } = {}) => {
    const tx = {
      wallet: {
        updateMany: jest.fn().mockResolvedValue({ count: debited }),
        update: jest.fn().mockResolvedValue({}),
      },
      txn: { create: jest.fn().mockResolvedValue({}) },
      ledgerEntry: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          name: 'Manager One',
          departmentId: 'dept-1',
          role: { name: 'manager' },
          managedDepartment: { id: 'dept-1' },
        }),
        findFirst: jest.fn().mockResolvedValue({
          id: 'emp-1',
          name: 'Employee One',
          wallet: { id: 'emp-wallet', status: 'active' },
        }),
      },
      department: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'dept-1',
          managerId: 'manager-1',
          wallet: { id: 'dept-wallet', status: 'active' },
        }),
      },
      category: { findFirst: jest.fn().mockResolvedValue({ id: 'payroll' }) },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    return { prisma, tx };
  };
  const dto = { kind: 'SALARY', amount: 1200, recipientUserId: 'emp-1', categoryId: 'payroll' };

  it('moves money from the department wallet to the employee and records both ledger sides', async () => {
    const { prisma, tx } = build();

    const result = await new LedgerService(prisma).sendPayment('manager-1', dto);

    expect(tx.wallet.updateMany).toHaveBeenCalledWith({
      where: { id: 'dept-wallet', status: 'active', balance: { gte: 1200 } },
      data: { balance: { decrement: 1200 } },
    });
    expect(tx.wallet.update).toHaveBeenCalledWith({
      where: { id: 'emp-wallet' },
      data: { balance: { increment: 1200 } },
    });
    expect(tx.ledgerEntry.create).toHaveBeenCalledTimes(2);
    expect(result.recipient).toBe('Employee One');
  });

  it('rejects the payment when the department wallet is short', async () => {
    const { prisma, tx } = build({ debited: 0 });

    await expect(new LedgerService(prisma).sendPayment('manager-1', dto)).rejects.toThrow(
      BadRequestException,
    );
    expect(tx.txn.create).not.toHaveBeenCalled();
  });

  it('requires an employee for salary payments', async () => {
    const { prisma } = build();

    await expect(
      new LedgerService(prisma).sendPayment('manager-1', { ...dto, recipientUserId: '' }),
    ).rejects.toThrow(BadRequestException);
  });
});