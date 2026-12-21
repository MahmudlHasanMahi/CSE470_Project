import { Controller, Dependencies, Bind, Get, Post, Patch, Req, Query, Param } from '@nestjs/common';
import { PaymentNotificationService } from './payment-notification.service';

const uid = (req) => req.user.id;

@Controller('payment-notifications')
@Dependencies(PaymentNotificationService)
export class PaymentNotificationController {
  constructor(service) {
    this.service = service;
  }

  @Get()
  @Bind(Req(), Query())
  list(req, query) {
    return this.service.list(uid(req), query);
  }

  @Get('unread-count')
  @Bind(Req())
  unreadCount(req) {
    return this.service.unreadCount(uid(req));
  }

  // Must stay ABOVE ':id/read' so "read-all" is not mistaken for an id
  @Patch('read-all')
  @Bind(Req())
  markAllRead(req) {
    return this.service.markAllRead(uid(req));
  }

  @Patch(':id/read')
  @Bind(Req(), Param('id'))
  markRead(req, id) {
    return this.service.markRead(uid(req), id);
  }

  // For demo and testing: run the checker right now
  @Post('generate')
  @Bind(Req())
  generate(req) {
    return this.service.generate(uid(req));
  }
}