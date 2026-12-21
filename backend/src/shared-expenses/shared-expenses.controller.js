import {
  Controller,
  Get,
  Post,
  Delete,
  Patch,
  Bind,
  Body,
  Param,
  Query,
  Req,
  Dependencies,
} from '@nestjs/common';
import { SharedExpensesService } from './shared-expenses.service';

@Controller('shared-expenses')
@Dependencies(SharedExpensesService)
export class SharedExpensesController {
  constructor(sharedExpensesService) {
    this.sharedExpensesService = sharedExpensesService;
  }

  @Get('people')
  @Bind(Req(), Query('search'))
  people(req, search) {
    return this.sharedExpensesService.findPeople(req.user.id, search);
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.sharedExpensesService.createSharedExpense(req.user.id, body);
  }

  @Get()
  @Bind(Req())
  findAll(req) {
    return this.sharedExpensesService.listSharedExpenses(req.user.id);
  }

  @Get(':id')
  @Bind(Req(), Param('id'))
  findOne(req, id) {
    return this.sharedExpensesService.getSharedExpense(req.user.id, id);
  }
}

@Controller('ious')
@Dependencies(SharedExpensesService)
export class IousController {
  constructor(sharedExpensesService) {
    this.sharedExpensesService = sharedExpensesService;
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.sharedExpensesService.createIou(req.user.id, body);
  }

  @Get('notifications')
  @Bind(Req())
  notifications(req) {
    return this.sharedExpensesService.listSettlementNotifications(req.user.id);
  }

  @Get('notifications/unread-count')
  @Bind(Req())
  unreadNotificationCount(req) {
    return this.sharedExpensesService.settlementNotificationUnreadCount(
      req.user.id,
    );
  }

  @Patch('notifications/read-all')
  @Bind(Req())
  markAllNotificationsRead(req) {
    return this.sharedExpensesService.markAllSettlementNotificationsRead(
      req.user.id,
    );
  }

  @Patch('notifications/:id/read')
  @Bind(Req(), Param('id'))
  markNotificationRead(req, id) {
    return this.sharedExpensesService.markSettlementNotificationRead(
      req.user.id,
      id,
    );
  }

  @Delete(':id')
  @Bind(Req(), Param('id'))
  remove(req, id) {
    return this.sharedExpensesService.cancelIou(req.user.id, id);
  }
}

@Controller('balances')
@Dependencies(SharedExpensesService)
export class BalancesController {
  constructor(sharedExpensesService) {
    this.sharedExpensesService = sharedExpensesService;
  }

  @Get()
  @Bind(Req())
  findAll(req) {
    return this.sharedExpensesService.getBalances(req.user.id);
  }

  @Get(':userId')
  @Bind(Req(), Param('userId'))
  findOne(req, userId) {
    return this.sharedExpensesService.getBalanceDetails(req.user.id, userId);
  }

  @Post(':userId/settle')
  @Bind(Req(), Param('userId'), Body())
  settle(req, userId, body) {
    return this.sharedExpensesService.settleBalance(req.user.id, userId, body);
  }
}
