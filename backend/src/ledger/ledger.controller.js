import { Controller, Dependencies, Bind, Get, Post, Req, Body, Query } from '@nestjs/common';
import { LedgerService } from './ledger.service';

const uid = (req) => req.user.id;

@Controller('ledger')
@Dependencies(LedgerService)
export class LedgerController {
  constructor(ledgerService) {
    this.ledgerService = ledgerService;
  }

  @Get()
  @Bind(Req(), Query())
  list(req, query) {
    return this.ledgerService.list(uid(req), query);
  }

  @Get('team')
  @Bind(Req(), Query())
  listTeam(req, query) {
    return this.ledgerService.listTeam(uid(req), query);
  }

  // Everything that matches the filters, for CSV and the printable statement
  @Get('export')
  @Bind(Req(), Query())
  exportMine(req, query) {
    return this.ledgerService.exportMine(uid(req), query);
  }

  @Get('team/export')
  @Bind(Req(), Query())
  exportTeam(req, query) {
    return this.ledgerService.exportTeam(uid(req), query);
  }

  @Post()
  @Bind(Req(), Body())
  create(req, body) {
    return this.ledgerService.create(uid(req), body);
  }

  @Post('payments')
  @Bind(Req(), Body())
  sendPayment(req, body) {
    return this.ledgerService.sendPayment(uid(req), body);
  }

  @Post('import')
  @Bind(Req(), Body())
  importCsv(req, body) {
    return this.ledgerService.importCsv(uid(req), body);
  }
}