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
  
  import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
  import { SupportService } from './support.service';
  
  const person = (id, role, extra = {}) => ({
    id,
    name: id,
    departmentId: 'dept-1',
    role: { name: role },
    managedDepartment: null,
    ...extra,
  });
  const ticket = (extra = {}) => ({
    id: 'ticket-1',
    userId: 'emp-1',
    status: 'OPEN',
    userUnread: false,
    staffUnread: true,
    messages: [],
    user: { id: 'emp-1', departmentId: 'dept-1', role: { name: 'employee' } },
    ...extra,
  });
  const makePrisma = (actor, found) => ({
    user: { findUnique: jest.fn().mockResolvedValue(actor) },
    supportTicket: {
      findUnique: jest.fn().mockResolvedValue(found),
      update: jest.fn().mockResolvedValue({}),
      create: jest.fn(),
    },
    supportMessage: { create: jest.fn().mockResolvedValue({}) },
    $transaction: jest.fn((operations) => Promise.all(operations)),
  });
  
  describe('SupportService', () => {
    it('stops organization admins from opening tickets', async () => {
      const service = new SupportService(makePrisma(person('admin-1', 'org_admin')));
  
      await expect(
        service.createTicket('admin-1', { subject: 'Help', category: 'OTHER', message: 'Something is wrong here' }),
      ).rejects.toThrow(ForbiddenException);
    });
  
    it('requires a transaction for a dispute', async () => {
      const service = new SupportService(makePrisma(person('emp-1', 'employee')));
  
      await expect(
        service.createTicket('emp-1', {
          subject: 'Wrong charge',
          category: 'TRANSACTION_DISPUTE',
          message: 'I was charged twice for this',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  
    it('hides tickets from other employees', async () => {
      const service = new SupportService(makePrisma(person('emp-2', 'employee'), ticket()));
  
      await expect(service.getTicket('emp-2', 'ticket-1')).rejects.toThrow(NotFoundException);
    });
  
    it('lets the department manager change the status but not a manager of another department', async () => {
      const own = person('mgr-1', 'manager', { managedDepartment: { id: 'dept-1' } });
      const other = person('mgr-2', 'manager', { managedDepartment: { id: 'dept-2' } });
  
      const prismaOwn = makePrisma(own, ticket());
      await expect(
        new SupportService(prismaOwn).setStatus('mgr-1', 'ticket-1', 'RESOLVED', 'Refunded'),
      ).resolves.toEqual({ status: 'RESOLVED' });
      expect(prismaOwn.$transaction).toHaveBeenCalled();
  
      await expect(
        new SupportService(makePrisma(other, ticket())).setStatus('mgr-2', 'ticket-1', 'RESOLVED'),
      ).rejects.toThrow(NotFoundException);
    });
  
    it('blocks new messages on a closed ticket', async () => {
      const service = new SupportService(
        makePrisma(person('emp-1', 'employee'), ticket({ status: 'RESOLVED' })),
      );
  
      await expect(
        service.addMessage('emp-1', 'ticket-1', { message: 'Hello again' }),
      ).rejects.toThrow(BadRequestException);
    });
  
    it('moves an open ticket to in review when staff reply', async () => {
      const manager = person('mgr-1', 'manager', { managedDepartment: { id: 'dept-1' } });
      const prisma = makePrisma(manager, ticket());
      const service = new SupportService(prisma);
  
      await service.addMessage('mgr-1', 'ticket-1', { message: 'Looking into it now' });
  
      expect(prisma.supportTicket.update).toHaveBeenCalledWith({
        where: { id: 'ticket-1' },
        data: { userUnread: true, status: 'IN_REVIEW' },
      });
    });
  });