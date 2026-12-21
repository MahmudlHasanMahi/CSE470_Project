import {
  Injectable,
  Dependencies,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
@Dependencies(PrismaService)
export class UsersService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  async getMe(userId) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: true },
    });
    if (!user || user.status !== 'active') throw new UnauthorizedException();

    // wallets the user directly owns
    const ownWallets = await this.prisma.wallet.count({
      where: { userId, status: 'active' },
    });

    // wallets the user was added to as a member
    const memberWallets = await this.prisma.walletMember.count({
      where: { userId, status: 'active', wallet: { status: 'active' } },
    });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role.name,
      department: user.department.name,
      walletCount: ownWallets + memberWallets,
    };
  }

  async getRecurringRecipients(userId) {
    const actor = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        role: { select: { name: true } },
        departmentId: true,
        managedDepartment: { select: { id: true } },
      },
    });
    if (!actor) throw new UnauthorizedException();

    const roleName = String(actor.role?.name || '').toLowerCase();
    const isOrgAdmin = ['admin', 'org_admin', 'organization_admin'].includes(roleName);
    const isManager = [
      'manager',
      'dept_admin',
      'department_admin',
      'department_manager',
    ].includes(roleName);
    if (!isOrgAdmin && !isManager) {
      throw new ForbiddenException('Only managers and organization admins can schedule department payments');
    }

    let departmentId = actor.managedDepartment?.id || actor.departmentId;
    if (isManager && !departmentId) {
      throw new ForbiddenException('You are not assigned to a department');
    }

    const [departments, employees] = await Promise.all([
      this.prisma.department.findMany({
        where: isOrgAdmin ? {} : { id: departmentId },
        select: {
          id: true,
          name: true,
          wallets: {
            where: { status: 'active' },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            take: 1,
            select: { id: true, name: true, status: true },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.user.findMany({
        where: {
          status: 'active',
          role: { name: 'employee' },
          ...(isOrgAdmin ? {} : { departmentId }),
        },
        select: {
          id: true,
          name: true,
          email: true,
          departmentId: true,
          department: { select: { name: true } },
        },
        orderBy: { name: 'asc' },
      }),
    ]);

    return {
      employees: employees.map(({ department, ...employee }) => ({
        ...employee,
        departmentName: department?.name || 'Unassigned',
      })),
      departments: departments.map(({ wallets, ...department }) => ({
        ...department,
        wallet: wallets[0] || null,
      })),
    };
  }

  // Active employees in the signed-in manager's department. Org admins get
  // everyone when they have no department of their own.
  async getDepartmentMembers(userId) {
    const me = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        departmentId: true,
        role: { select: { name: true } },
      },
    });
    if (!me || !['manager', 'org_admin'].includes(me.role?.name)) {
      throw new ForbiddenException('Only managers can view department members');
    }

    const isOrgAdmin = me.role.name === 'org_admin';
    if (!isOrgAdmin && !me.departmentId) return [];

    const users = await this.prisma.user.findMany({
      where: {
        status: 'active',
        id: { not: userId },
        ...(isOrgAdmin
          ? me.departmentId
            ? { departmentId: me.departmentId }
            : {}
          : { departmentId: me.departmentId }),
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: { select: { name: true } },
        department: { select: { name: true } },
      },
    });

    return users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role?.name ?? null,
      department: u.department?.name ?? null,
    }));
  }
}
