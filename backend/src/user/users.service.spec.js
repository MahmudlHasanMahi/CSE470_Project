jest.mock('@nestjs/common', () => ({
  Dependencies: () => (target) => target,
  ForbiddenException: class ForbiddenException extends Error {},
  Injectable: () => (target) => target,
  UnauthorizedException: class UnauthorizedException extends Error {},
}));
jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { UsersService } from './users.service';

describe('UsersService.getRecurringRecipients', () => {
  it('allows admins to load organization-wide payment recipients', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'admin' },
          departmentId: null,
          managedDepartment: null,
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      department: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    await expect(
      new UsersService(prisma).getRecurringRecipients('admin-1'),
    ).resolves.toEqual({ employees: [], departments: [] });

    expect(prisma.department.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: {} }),
    );
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ role: { name: 'employee' } }),
      }),
    );
  });

  it('returns the oldest active department wallet for existing payment forms', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          role: { name: 'admin' },
          departmentId: null,
          managedDepartment: null,
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      department: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'dept-1',
            name: 'Finance',
            wallets: [{ id: 'wallet-1', name: 'Main', status: 'active' }],
          },
          { id: 'dept-2', name: 'Operations', wallets: [] },
        ]),
      },
    };

    await expect(
      new UsersService(prisma).getRecurringRecipients('admin-1'),
    ).resolves.toEqual({
      employees: [],
      departments: [
        {
          id: 'dept-1',
          name: 'Finance',
          wallet: { id: 'wallet-1', name: 'Main', status: 'active' },
        },
        { id: 'dept-2', name: 'Operations', wallet: null },
      ],
    });
  });
});
