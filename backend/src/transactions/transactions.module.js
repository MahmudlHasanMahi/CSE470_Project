import { Module } from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { TransactionsController } from './transactions.controller';
import { IncomeExpenseService } from './income-expense.service';
import { IncomeExpenseController } from './income-expense.controller';

@Module({
  controllers: [TransactionsController, IncomeExpenseController],
  providers: [TransactionsService, IncomeExpenseService],
  exports: [TransactionsService, IncomeExpenseService],
})
export class TransactionsModule {}
