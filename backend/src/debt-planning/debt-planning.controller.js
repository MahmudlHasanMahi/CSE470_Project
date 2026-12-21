import {
  Bind,
  Controller,
  Dependencies,
  Get,
  Query,
  Req,
} from '@nestjs/common';
import { DebtPlanningService } from './debt-planning.service';

@Controller('debt-planning')
@Dependencies(DebtPlanningService)
export class DebtPlanningController {
  constructor(debtPlanningService) {
    this.debtPlanningService = debtPlanningService;
  }

  @Get('plan')
  @Bind(Req(), Query('strategy'), Query('includeSurplus'))
  plan(req, strategy, includeSurplus) {
    return this.debtPlanningService.getPlan(
      req.user.id,
      strategy,
      includeSurplus,
    );
  }
}
