import {
  Controller,
  Get,
  Bind,
  Param,
  Req,
  Dependencies,
  Body,
  Post,
  Patch,
  Query,
} from '@nestjs/common';
import { WalletsService } from './wallets.service';
import { TransactionsService } from '../transactions/transactions.service';

@Controller('wallets')
@Dependencies(WalletsService, TransactionsService)
export class WalletsController {
  constructor(walletsService, transactionsService) {
    this.walletsService = walletsService;
    this.transactionsService = transactionsService;
  }

  @Get('me/transactions')
  @Bind(Req())
  getMyTransactions(req) {
    return this.transactionsService.getAllTransactionForUser(req.user.id);
  }
  @Get(':id/transactions')
  @Bind(Param('id'), Req())
  async getTransactions(id, req) {
    await this.walletsService.assertCanAccess(req.user.id, id);
    return this.transactionsService.getTransactionForWallet(id);
  }
  @Get(':id/members')
  @Bind(Param('id'), Req())
  getMembers(id, req) {
    return this.walletsService.getWalletMembers(req.user.id, id);
  }
  @Post(':id/members')
  @Bind(Param('id'), Body(), Req())
  addMember(id, body, req) {
    return this.walletsService.addWalletMember(req.user.id, id, body);
  }
  @Patch(':id/members/freeze')
  @Bind(Param('id'), Body(), Req())
  freezeMembers(id, body, req) {
    return this.walletsService.bulkFreezeWalletMembers(
      req.user.id,
      id,
      body,
    );
  }
  @Patch(':id/members/limits')
  @Bind(Param('id'), Body(), Req())
  adjustMemberLimits(id, body, req) {
    return this.walletsService.adjustWalletMemberLimits(
      req.user.id,
      id,
      body,
    );
  }
  @Patch(':id/members/:memberId')
  @Bind(Param('id'), Param('memberId'), Body(), Req())
  updateMember(id, memberId, body, req) {
    return this.walletsService.updateWalletMember(
      req.user.id,
      id,
      memberId,
      body,
    );
  }
  @Post()
  @Bind(Body(), Req())
  create(body, req) {
    return this.walletsService.createWallet(req.user.id, body);
  }
  @Patch('freeze')
  @Bind(Body(), Req())
  bulkFreeze(body, req) {
    const walletIds =
      body?.walletIds ?? (body?.walletId ? [body.walletId] : undefined);
    return this.walletsService.bulkFreezeMemberships(
      req.user.id,
      walletIds,
      body?.frozen ?? true,
    );
  }
  @Post(':id/topup')
  @Bind(Param('id'), Body(), Req())
  topUp(id, body, req) {
    return this.walletsService.topUp(req.user.id, id, body?.amount);
  }
  @Get('transfer-targets')
  @Bind(Req(), Query('q'))
  listTransferTargets(req, q) {
    return this.walletsService.listTransferTargets(req.user.id, q);
  }
  @Get(':id')
  @Bind(Param('id'), Req())
  getWallet(id, req) {
    return this.walletsService.getWalletById(req.user.id, id);
  }
  @Post('external-accounts')
  @Bind(Param('id'), Body(), Req())
  createExternalAccount(id, body, req) {
    return this.walletsService.createExternalAccount(req.user.id, body);
  }
  @Get('external-accounts/:id')
  @Bind(Param('id'), Req())
  getExternalAccount(id, req) {
    return this.walletsService.getExternalAccountById(req.user.id, id);
  }
}
