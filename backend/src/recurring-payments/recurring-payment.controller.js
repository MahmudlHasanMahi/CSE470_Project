import {
  Controller,
  Dependencies,
  Bind,
  Get,
  Post,
  Patch,
  Delete,
  Req,
  Body,
  Param,
} from '@nestjs/common';
import { RecurringPaymentsService } from './recurring-payment.service';

const uid = (req) => req.user.id 
@Controller('recurring-payments')
@Dependencies(RecurringPaymentsService)
export class RecurringPaymentsController {
  constructor(service) {
    this.service = service;
  }

  @Get()
  @Bind(Req())
  list(req) {
    return this.service.list(uid(req));
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.service.create(uid(req), body);
  }

  @Patch(':id/continue')
  @Bind(Req(), Param('id'), Body())
  continueRecurring(req, id, body) {
    return this.service.continueRecurring(uid(req), id, body.duration);
  }

  @Patch(':id/status')
  @Bind(Req(), Param('id'), Body())
  setStatus(req, id, body) {
    return this.service.setStatus(uid(req), id, body.status);
  }

  // For demo/testing: run the due-payment check now
  @Post('process-due')
  @Bind(Req())
  processDue(req) {
    return this.service.processDue(uid(req));
  }

  @Post(':id/pay')
  @Bind(Req(), Param('id'))
  pay(req, id) {
    return this.service.payNow(uid(req), id);
  }
}
