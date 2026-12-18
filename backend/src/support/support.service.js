import {
    Injectable,
    Dependencies,
    BadRequestException,
    ForbiddenException,
    NotFoundException,
  } from '@nestjs/common';
  import { promises as fs } from 'fs';
  import path from 'path';
  import { randomUUID } from 'crypto';
  import { PrismaService } from '../prisma/prisma.service';
  
  const CATEGORIES = ['TRANSACTION_DISPUTE', 'SALARY', 'LEDGER', 'RECURRING_PAYMENT', 'WALLET', 'LOAN', 'OTHER'];
  const STATUSES = ['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'];
  const CLOSED = ['RESOLVED', 'REJECTED'];
  const STATUS_LABEL = { OPEN: 'Open', IN_REVIEW: 'In review', RESOLVED: 'Resolved', REJECTED: 'Rejected' };
  const MANAGER_ROLES = [
    'manager', 'dept_admin', 'department_admin', 'department_manager',
    'departmental_admin', 'departmental_manager',
  ];
  const ADMIN_ROLES = ['org_admin', 'organization_admin', 'admin'];
  const ALLOWED_FILES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'application/pdf': '.pdf' };
  const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'support');
  const normalizeRole = (name) => String(name || '').toLowerCase().replace(/[\s-]+/g, '_');
  
  // What we need to know about the person who opened a ticket
  const TICKET_USER = {
    select: {
      id: true,
      name: true,
      departmentId: true,
      role: { select: { name: true } },
      department: { select: { name: true } },
    },
  };
  
  @Injectable()
  @Dependencies(PrismaService)
  export class SupportService {
    constructor(prisma) {
      this.prisma = prisma;
    }
  
    // ---------- who is asking? ----------
    async getActor(userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          departmentId: true,
          role: { select: { name: true } },
          managedDepartment: { select: { id: true } },
        },
      });
      if (!user) throw new NotFoundException('User not found');
      const role = normalizeRole(user.role?.name);
      const level = ADMIN_ROLES.includes(role)
        ? 'ADMIN'
        : MANAGER_ROLES.includes(role)
          ? 'MANAGER'
          : 'EMPLOYEE';
      return {
        id: user.id,
        name: user.name,
        level,
        departmentId: user.managedDepartment?.id || user.departmentId,
      };
    }
  
    // Tickets a manager or admin is responsible for answering (null = nothing to answer)
    inboxWhere(actor) {
      if (actor.level === 'ADMIN') return {};
      if (actor.level === 'MANAGER' && actor.departmentId) {
        return {
          user: { is: { departmentId: actor.departmentId, role: { is: { name: 'employee' } } } },
        };
      }
      return null;
    }
  
    // Admins answer everything. Managers answer employees of their own department.
    canHandle(actor, ticket) {
      if (actor.level === 'ADMIN') return true;
      return (
        actor.level === 'MANAGER' &&
        ticket.user.role?.name === 'employee' &&
        ticket.user.departmentId === actor.departmentId
      );
    }
  
    async loadAccessible(actor, ticketId) {
      const ticket = await this.prisma.supportTicket.findUnique({
        where: { id: ticketId },
        include: {
          user: TICKET_USER,
          resolvedBy: { select: { name: true } },
          messages: {
            orderBy: { createdAt: 'asc' },
            include: { sender: { select: { id: true, name: true } } },
          },
        },
      });
      const isOwner = ticket?.userId === actor.id;
      const handler = ticket ? this.canHandle(actor, ticket) : false;
      // Same message for "missing" and "not yours" so ticket ids can't be probed
      if (!ticket || (!isOwner && !handler)) throw new NotFoundException('Ticket not found');
      return { ticket, isOwner, handler };
    }
  
    // ---------- files ----------
    async saveAttachment(file) {
      if (!file) return {};
      if (!ALLOWED_FILES[file.mimetype]) {
        throw new BadRequestException('Attach a PNG, JPG or PDF file');
      }
      await fs.mkdir(UPLOAD_DIR, { recursive: true });
      const stored = `${randomUUID()}${ALLOWED_FILES[file.mimetype]}`;
      await fs.writeFile(path.join(UPLOAD_DIR, stored), file.buffer);
      return {
        attachmentPath: stored,
        attachmentName: String(file.originalname || 'attachment').slice(0, 120),
        attachmentType: file.mimetype,
      };
    }
  
    async getAttachment(userId, messageId) {
      const message = await this.prisma.supportMessage.findUnique({
        where: { id: messageId },
        include: { ticket: { include: { user: TICKET_USER } } },
      });
      if (!message?.attachmentPath) throw new NotFoundException('Attachment not found');
      const actor = await this.getActor(userId);
      const allowed = message.ticket.userId === actor.id || this.canHandle(actor, message.ticket);
      if (!allowed) throw new NotFoundException('Attachment not found');
      return {
        path: path.join(UPLOAD_DIR, path.basename(message.attachmentPath)),
        name: message.attachmentName || 'attachment',
        type: message.attachmentType,
      };
    }
  
    // ---------- tickets ----------
    newReference() {
      const d = new Date();
      const day = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
      return `TKT-${day}-${Math.floor(1000 + Math.random() * 9000)}`;
    }
  
    // A user may only dispute a transaction they took part in
    async assertInvolved(userId, reference) {
      const txn = await this.prisma.txn.findFirst({
        where: {
          reference,
          OR: [
            { createdBy: userId },
            { destinationWallet: { is: { userId } } },
            { sourceWallet: { is: { userId } } },
            { sourceWallet: { is: { department: { is: { managerId: userId } } } } },
          ],
        },
        select: { id: true },
      });
      if (!txn) throw new BadRequestException('Choose one of your own transactions');
    }
  
    async createTicket(userId, dto, file) {
      const actor = await this.getActor(userId);
      if (actor.level === 'ADMIN') {
        throw new ForbiddenException('Organization admins answer tickets; there is nobody above to escalate to');
      }
      const subject = String(dto.subject || '').trim();
      const category = String(dto.category || '').toUpperCase();
      const message = String(dto.message || '').trim();
      const txnReference = String(dto.txnReference || '').trim() || null;
  
      if (subject.length < 3 || subject.length > 120) {
        throw new BadRequestException('Subject must be 3 to 120 characters');
      }
      if (!CATEGORIES.includes(category)) throw new BadRequestException('Choose a category');
      if (message.length < 10 || message.length > 2000) {
        throw new BadRequestException('Describe the issue in 10 to 2000 characters');
      }
      if (category === 'TRANSACTION_DISPUTE' && !txnReference) {
        throw new BadRequestException('Choose the transaction you are disputing');
      }
      if (txnReference) await this.assertInvolved(userId, txnReference);
  
      const attachment = await this.saveAttachment(file);
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await this.prisma.supportTicket.create({
            data: {
              reference: this.newReference(),
              userId,
              subject,
              category,
              txnReference,
              staffUnread: true,
              userUnread: false,
              messages: { create: { senderId: userId, body: message, ...attachment } },
            },
            select: { id: true, reference: true },
          });
        } catch (e) {
          if (e.code !== 'P2002' || attempt === 2) throw e; // reference collision: try another
        }
      }
    }
  
    async list(userId, query) {
      const actor = await this.getActor(userId);
      const view = query.view === 'inbox' ? 'inbox' : 'mine';
      const where = view === 'inbox' ? this.inboxWhere(actor) : { userId: actor.id };
      if (!where) throw new ForbiddenException('You do not answer tickets');
      if (STATUSES.includes(query.status)) where.status = query.status;
  
      return this.prisma.supportTicket.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: 100,
        include: {
          user: { select: { name: true, department: { select: { name: true } } } },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { body: true, createdAt: true, isSystem: true },
          },
        },
      });
    }
  
    async getTicket(userId, ticketId) {
      const actor = await this.getActor(userId);
      const { ticket, isOwner, handler } = await this.loadAccessible(actor, ticketId);
  
      // Opening the ticket marks it as read for this side (keep updatedAt so the list order stays)
      if (isOwner && ticket.userUnread) {
        await this.prisma.supportTicket.update({
          where: { id: ticketId },
          data: { userUnread: false, updatedAt: ticket.updatedAt },
        });
      } else if (!isOwner && handler && ticket.staffUnread) {
        await this.prisma.supportTicket.update({
          where: { id: ticketId },
          data: { staffUnread: false, updatedAt: ticket.updatedAt },
        });
      }
  
      const open = !CLOSED.includes(ticket.status);
      return {
        ticket,
        permissions: { canReply: open, canChangeStatus: handler },
      };
    }
  
    async addMessage(userId, ticketId, dto, file) {
      const actor = await this.getActor(userId);
      const { ticket, isOwner } = await this.loadAccessible(actor, ticketId);
      if (CLOSED.includes(ticket.status)) {
        throw new BadRequestException('This ticket is closed. Open a new ticket if the problem continues.');
      }
      const body = String(dto.message || '').trim();
      if (!body && !file) throw new BadRequestException('Write a message or attach a file');
      if (body.length > 2000) throw new BadRequestException('Message is too long (2000 characters max)');
  
      const attachment = await this.saveAttachment(file);
      const [message] = await this.prisma.$transaction([
        this.prisma.supportMessage.create({
          data: { ticketId, senderId: userId, body, ...attachment },
        }),
        this.prisma.supportTicket.update({
          where: { id: ticketId },
          data: isOwner
            ? { staffUnread: true }
            : { userUnread: true, ...(ticket.status === 'OPEN' ? { status: 'IN_REVIEW' } : {}) },
        }),
      ]);
      return message;
    }
  
    async setStatus(userId, ticketId, statusInput, note) {
      const actor = await this.getActor(userId);
      const { ticket, handler } = await this.loadAccessible(actor, ticketId);
      if (!handler) throw new ForbiddenException('Only the responsible manager or an admin can change the status');
  
      const status = String(statusInput || '').toUpperCase();
      if (!STATUSES.includes(status) || status === 'OPEN') {
        throw new BadRequestException('Status must be IN_REVIEW, RESOLVED or REJECTED');
      }
      if (ticket.status === status) {
        throw new BadRequestException(`Ticket is already ${STATUS_LABEL[status]}`);
      }
  
      const cleanNote = String(note || '').trim().slice(0, 500);
      const closed = CLOSED.includes(status);
      await this.prisma.$transaction([
        this.prisma.supportTicket.update({
          where: { id: ticketId },
          data: {
            status,
            userUnread: true,
            resolvedById: closed ? userId : null,
            resolvedAt: closed ? new Date() : null,
          },
        }),
        this.prisma.supportMessage.create({
          data: {
            ticketId,
            senderId: userId,
            isSystem: true,
            body: `${actor.name} changed the status to ${STATUS_LABEL[status]}.${cleanNote ? ` Note: ${cleanNote}` : ''}`,
          },
        }),
      ]);
      return { status };
    }
  
    async unreadCount(userId) {
      const actor = await this.getActor(userId);
      const inboxWhere = this.inboxWhere(actor);
      const [mine, inbox] = await Promise.all([
        this.prisma.supportTicket.count({ where: { userId: actor.id, userUnread: true } }),
        inboxWhere
          ? this.prisma.supportTicket.count({ where: { ...inboxWhere, staffUnread: true } })
          : 0,
      ]);
      return { mine, inbox, count: mine + inbox };
    }
  
    // Transactions the user can dispute (for the dropdown)
    myTransactions(userId) {
      return this.prisma.txn.findMany({
        where: {
          OR: [
            { createdBy: userId },
            { destinationWallet: { is: { userId } } },
            { sourceWallet: { is: { userId } } },
            { sourceWallet: { is: { department: { is: { managerId: userId } } } } },
          ],
        },
        orderBy: { occurredAt: 'desc' },
        take: 50,
        select: { reference: true, description: true, type: true, amount: true, status: true, occurredAt: true },
      });
    }
  }