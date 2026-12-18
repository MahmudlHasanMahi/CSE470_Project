import { Module } from '@nestjs/common';
import {
  BalancesController,
  IousController,
  SharedExpensesController,
} from './shared-expenses.controller';
import { SharedExpensesService } from './shared-expenses.service';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [TransactionsModule],
  controllers: [SharedExpensesController, IousController, BalancesController],
  providers: [SharedExpensesService],
})
export class SharedExpensesModule {}
