import { Module } from '@nestjs/common';
import { FinancialHealthController } from './financial-health.controller';
import { FinancialHealthService } from './financial-health.service';
import { WalletsModule } from '../wallets/wallets.module';
import { LoansModule } from '../loans/loans.module';

@Module({
  imports: [WalletsModule, LoansModule],
  controllers: [FinancialHealthController],
  providers: [FinancialHealthService],
  exports: [FinancialHealthService], // Financial Scenarios reuses it as its baseline
})
export class FinancialHealthModule {}
