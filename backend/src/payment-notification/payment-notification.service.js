import { Injectable, Dependencies, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const DAY = 24 * 60 * 60 * 1000;
// const UPCOMING_REMINDER_DAYS = 7;
const SCHEDULE_TIME_ZONE = 'Asia/Dhaka';

const utcDay = (date) => {
  const value = new Date(date);
  return Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
  );
};
const scheduleDay = (date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SCHEDULE_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const part = (type) => Number(parts.find((item) => item.type === type).value);
  return Date.UTC(part('year'), part('month') - 1, part('day'));
};

@Injectable()
@Dependencies(PrismaService)
export class PaymentNotificationService {
  constructor(prisma) {
    this.prisma = prisma;
  }

  // Runs the checker every minute while the backend is running
  async onModuleInit() {
    try {
      await this.generate();
    } catch (e) {
      console.error('notification generate failed', e);
    }
    this.timer = setInterval(
      () =>
        this.generate().catch((e) =>
          console.error('notification generate failed', e),
        ),
      60_000,
    );
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  fmt(date) {
    return new Date(date).toISOString().slice(0, 10);
  }

  // Creates every alert that should exist right now. Safe to run repeatedly:
  // the unique rule in the table (user + payment + type + date) blocks duplicates.
  async generate(userId) {
    const now = new Date();
    const today = scheduleDay(now);
    // A reminder for a date that has already passed is no longer useful, so clear it
    await this.prisma.paymentNotification.updateMany({
      where: {
        type: { in: ['UPCOMING', 'ENDING'] },
        isRead: false,
        dueDate: { lt: new Date(today) },
        ...(userId ? { userId } : {}),
      },
      data: { isRead: true },
    });
    
    const schedules = await this.prisma.recurringPayment.findMany({
      where: {
        AND: [
          {
            OR: [
              { status: 'ACTIVE' },
              { status: 'COMPLETED', endDate: { gte: now } },
            ],
          },
          ...(userId
            ? [
                {
                  OR: [
                    { userId },
                    { department: { is: { managerId: userId } } },
                  ],
                },
              ]
            : []),
        ],
      },
      include: { department: { select: { managerId: true } } },
    });
    const rows = [];

    for (const rp of schedules) {
      const daysUntilDue = Math.round((utcDay(rp.nextDueDate) - today) / DAY);
      const label = `${rp.name} (${Number(rp.amount).toFixed(2)} to ${rp.recipient})`;
      const notificationUserIds = [
        ...new Set([rp.userId, rp.department?.managerId].filter(Boolean)),
      ];

      // 1. Payment coming up inside the reminder window.
      // Skipped when the next date falls after the service end date (that payment never happens).
      const paymentWillHappen =
        !rp.endDate || utcDay(rp.nextDueDate) <= utcDay(rp.endDate);
      if (
        rp.status === 'ACTIVE' &&
        paymentWillHappen &&
        daysUntilDue >= 0 &&
        daysUntilDue <= rp.reminderDaysBefore
      ) {
        const dueDescription =
          daysUntilDue === 0
            ? 'is due today'
            : `is due in ${daysUntilDue} day${daysUntilDue === 1 ? '' : 's'}`;
        for (const notificationUserId of notificationUserIds) {
          rows.push({
            userId: notificationUserId,
            recurringPaymentId: rp.id,
            type: 'UPCOMING',
            dueDate: rp.nextDueDate,
            message: `Upcoming payment: ${label} ${dueDescription} (${this.fmt(rp.nextDueDate)}).`,
          });
        }
      }

      // 2. Payment passed its due date: manual-pay not settled, or auto-pay that failed
      if (rp.status === 'ACTIVE' && daysUntilDue < 0) {
        const daysOverdue = Math.abs(daysUntilDue);
        const lateText = `${daysOverdue} day${daysOverdue === 1 ? '' : 's'} ago (${this.fmt(rp.nextDueDate)})`;
        for (const notificationUserId of notificationUserIds) {
          rows.push({
            userId: notificationUserId,
            recurringPaymentId: rp.id,
            type: 'OVERDUE',
            dueDate: rp.nextDueDate,
            message: rp.autoPay
              ? `Auto-pay failed: ${label} could not be paid on its due date, ${lateText}. Check the wallet balance.`
              : `Overdue: ${label} was due ${lateText}.`,
          });
        }
      }
    //   if (rp.status === 'ACTIVE' && !rp.autoPay && daysUntilDue < 0) {
    //     const daysOverdue = Math.abs(daysUntilDue);
    //     for (const notificationUserId of notificationUserIds) {
    //       rows.push({
    //         userId: notificationUserId,
    //         recurringPaymentId: rp.id,
    //         type: 'OVERDUE',
    //         dueDate: rp.nextDueDate,
    //         message: `Overdue: ${label} was due ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} ago (${this.fmt(rp.nextDueDate)}).`,
    //       });
    //     }
    //   }

      // 3. Schedule is about to end
      const daysUntilEnd = rp.endDate
        ? Math.round((utcDay(rp.endDate) - today) / DAY)
        : null;
      if (
        daysUntilEnd !== null &&
        daysUntilEnd >= 0 &&
        daysUntilEnd <= rp.reminderDaysBefore
      ) {
        const endingDescription =
          daysUntilEnd === 0
            ? 'ends today'
            : `ends in ${daysUntilEnd} day${daysUntilEnd === 1 ? '' : 's'}`;
        for (const notificationUserId of notificationUserIds) {
          rows.push({
            userId: notificationUserId,
            recurringPaymentId: rp.id,
            type: 'ENDING',
            dueDate: rp.endDate,
            message: `Schedule ending: ${rp.name} ${endingDescription} (${this.fmt(rp.endDate)}).`,
          });
        }
      }
    }

    if (!rows.length) return { created: 0 };
    const res = await this.prisma.paymentNotification.createMany({
      data: rows,
      skipDuplicates: true,
    });
    await Promise.all(
      rows.map((row) =>
        this.prisma.paymentNotification.updateMany({
          where: {
            userId: row.userId,
            recurringPaymentId: row.recurringPaymentId,
            type: row.type,
            dueDate: row.dueDate,
          },
          data: { message: row.message },
        }),
      ),
    );
    return { created: res.count };
  }

  list(userId, query) {
    const where = { userId };
    if (query.unreadOnly === 'true') where.isRead = false;
    return this.prisma.paymentNotification.findMany({
      where,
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
  }

  async unreadCount(userId) {
    const count = await this.prisma.paymentNotification.count({
      where: { userId, isRead: false },
    });
    return { count };
  }

  async markRead(userId, id) {
    const n = await this.prisma.paymentNotification.findFirst({
      where: { id, userId },
    });
    if (!n) throw new NotFoundException('Notification not found');
    return this.prisma.paymentNotification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllRead(userId) {
    const res = await this.prisma.paymentNotification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
    return { updated: res.count };
  }
}
