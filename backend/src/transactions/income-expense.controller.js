import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  Bind,
  Dependencies,
  Req,
} from '@nestjs/common';
import { IncomeExpenseService } from './income-expense.service';

// Manual income and expense tracking: /api/transactions
// Everything is scoped to the logged-in user (req.user.id).
@Controller('transactions')
@Dependencies(IncomeExpenseService)
export class IncomeExpenseController {
  constructor(incomeExpenseService) {
    this.incomeExpenseService = incomeExpenseService;
  }

  // ?from=YYYY-MM-DD&to=YYYY-MM-DD&type=income|expense&categoryId=&paymentMethod=&q=&limit=&offset=
  @Get()
  @Bind(Req(), Query())
  list(req, query) {
    return this.incomeExpenseService.list(req.user.id, query);
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.incomeExpenseService.create(req.user.id, body);
  }

  @Patch(':id')
  @Bind(Req(), Param('id'), Body())
  update(req, id, body) {
    return this.incomeExpenseService.update(req.user.id, id, body);
  }

  @Delete(':id')
  @Bind(Req(), Param('id'))
  remove(req, id) {
    return this.incomeExpenseService.remove(req.user.id, id);
  }
}
