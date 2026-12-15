import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  Param,
  Bind,
  Dependencies,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { TransactionsService } from './transactions.service';

@Controller('users')
@Dependencies(TransactionsService)
export class TransactionsController {
  constructor(transactionsService) {
    this.transactionsService = transactionsService;
  }

  @Get('me/transactions')
  @Bind(Req())
  getMyTransactions(req) {
    return this.transactionsService.getAllTransactionForUser(req.user.id);
  }

  @Get('me/transactions/analytics')
  @Bind(Req(), Query('month'))
  getMyAnalytics(req, month) {
    return this.transactionsService.getExpenseAnalytics(req.user.id, month);
  }

  @Post('me/transactions')
  @Bind(Body(), Req())
  create(body, req) {
    return this.transactionsService.createTransactionForUser(req.user.id, body);
  }

  @Post('me/transactions/cash')
  @UseInterceptors(
    FileInterceptor('receipt', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  @Bind(Body(), Req(), UploadedFile())
  createCash(body, req, file) {
    return this.transactionsService.createCashTransactionForUser(
      req.user.id,
      body,
      file,
    );
  }

  @Get('me/transactions/:id/receipt')
  @Bind(Param('id'), Req(), Res())
  async getReceipt(id, req, res) {
    const receipt = await this.transactionsService.getReceiptForTransaction(
      req.user.id,
      id,
    );
    const safeName = receipt.originalName.replace(/[^\w.\- ]/g, '_');
    res.setHeader('Content-Type', receipt.mime);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${safeName}"`,
    );
    return res.sendFile(receipt.fullPath);
  }

  @Post('me/transactions/:id/receipt')
  @UseInterceptors(
    FileInterceptor('receipt', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  @Bind(Param('id'), Req(), UploadedFile())
  uploadReceipt(id, req, file) {
    return this.transactionsService.attachReceipt(req.user.id, id, file);
  }

  @Get('me/approvals')
  @Bind(Req())
  getMyApprovals(req) {
    return this.transactionsService.listApprovals(req.user.id);
  }

  @Post('me/approvals/:id/approve')
  @Bind(Param('id'), Req())
  approveTransaction(id, req) {
    return this.transactionsService.decideApproval(req.user.id, id, true);
  }

  @Post('me/approvals/:id/reject')
  @Bind(Param('id'), Req())
  rejectTransaction(id, req) {
    return this.transactionsService.decideApproval(req.user.id, id, false);
  }
}