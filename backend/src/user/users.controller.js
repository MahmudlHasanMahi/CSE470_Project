import { Controller, Get, Bind, Dependencies, Req } from '@nestjs/common';
import { UsersService } from './users.service';
import { WalletsService } from '../wallets/wallets.service';
import { TransactionsService } from '../transactions/transactions.service';

@Controller('users')
@Dependencies(UsersService, WalletsService, TransactionsService)
export class UsersController {
  constructor(usersService, walletsService, transactionsService) {
    this.usersService = usersService;
    this.walletsService = walletsService;
    this.transactionsService = transactionsService;
  }

  @Get('me')
  @Bind(Req())
  me(req) {
    return this.usersService.getMe(req.user.id);
  }

  @Get('recurring-recipients')
  @Bind(Req())
  recurringRecipients(req) {
    return this.usersService.getRecurringRecipients(req.user.id);
  }

  @Get('me/wallets')
  @Bind(Req())
  getMyWallets(req) {
    return this.walletsService.findForUser(req.user.id);
  }
  @Get('me/department-members')
  @Bind(Req())
  getDepartmentMembers(req) {
    return this.usersService.getDepartmentMembers(req.user.id);
  }
}
