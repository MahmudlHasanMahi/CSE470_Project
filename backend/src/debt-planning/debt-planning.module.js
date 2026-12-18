import { Module } from '@nestjs/common';
import { DebtPlanningController } from './debt-planning.controller';
import { DebtPlanningService } from './debt-planning.service';
import { FinancialHealthModule } from '../financial-health/financial-health.module';
import { LoansModule } from '../loans/loans.module';

@Module({
  imports: [FinancialHealthModule, LoansModule],
  controllers: [DebtPlanningController],
  providers: [DebtPlanningService],
})
export class DebtPlanningModule {}
