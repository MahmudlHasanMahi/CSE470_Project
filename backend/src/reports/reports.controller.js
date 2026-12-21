import { Controller, Get, Query, Bind, Dependencies, Req } from '@nestjs/common';
import { ReportsService } from './reports.service';

// Reports and cash-flow forecasting: /api/reports
@Controller('reports')
@Dependencies(ReportsService)
export class ReportsController {
  constructor(reportsService) {
    this.reportsService = reportsService;
  }

  // ?period=weekly|monthly&date=YYYY-MM-DD
  @Get('summary')
  @Bind(Req(), Query())
  summary(req, query) {
    return this.reportsService.summary(req.user.id, query);
  }

  // ?month=YYYY-MM (through month end) or ?days=30 (next N days)
  @Get('forecast')
  @Bind(Req(), Query())
  forecast(req, query) {
    return this.reportsService.forecast(req.user.id, query);
  }
}
