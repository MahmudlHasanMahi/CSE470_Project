import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Bind,
  Dependencies,
  Req,
} from '@nestjs/common';
import { SavingsGoalsService } from './savings-goals.service';

// Savings goals with virtual fund allocations: /api/savings-goals
// Allocations only earmark recorded funds; wallet balances never change here.
@Controller('savings-goals')
@Dependencies(SavingsGoalsService)
export class SavingsGoalsController {
  constructor(savingsGoalsService) {
    this.savingsGoalsService = savingsGoalsService;
  }

  @Get()
  @Bind(Req())
  list(req) {
    return this.savingsGoalsService.list(req.user.id);
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.savingsGoalsService.create(req.user.id, body);
  }

  @Get(':id')
  @Bind(Req(), Param('id'))
  get(req, id) {
    return this.savingsGoalsService.get(req.user.id, id);
  }

  @Patch(':id')
  @Bind(Req(), Param('id'), Body())
  update(req, id, body) {
    return this.savingsGoalsService.update(req.user.id, id, body);
  }

  @Delete(':id')
  @Bind(Req(), Param('id'))
  remove(req, id) {
    return this.savingsGoalsService.remove(req.user.id, id);
  }

  @Get(':id/allocations')
  @Bind(Req(), Param('id'))
  allocations(req, id) {
    return this.savingsGoalsService.listAllocations(req.user.id, id);
  }

  @Post(':id/allocate')
  @Bind(Req(), Param('id'), Body())
  allocate(req, id, body) {
    return this.savingsGoalsService.allocate(req.user.id, id, body);
  }

  @Post(':id/deallocate')
  @Bind(Req(), Param('id'), Body())
  deallocate(req, id, body) {
    return this.savingsGoalsService.deallocate(req.user.id, id, body);
  }
}
