import {
  Bind,
  Body,
  Controller,
  Dependencies,
  Get,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { LoansService } from './loans.service';

const uploadDocument = () =>
  UseInterceptors(
    FileInterceptor('document', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  );

@Controller('loans')
@Dependencies(LoansService)
export class LoansController {
  constructor(loansService) {
    this.loansService = loansService;
  }

  @Post()
  @uploadDocument()
  @Bind(Req(), Body(), UploadedFile())
  create(req, body, file) {
    return this.loansService.create(req.user.id, body, file);
  }

  @Get('summary')
  @Bind(Req())
  summary(req) {
    return this.loansService.getDebtSummary(req.user.id);
  }

  @Get()
  @Bind(Req())
  list(req) {
    return this.loansService.list(req.user.id);
  }

  @Get(':id')
  @Bind(Param('id'), Req())
  get(id, req) {
    return this.loansService.getLoan(req.user.id, id);
  }

  @Post(':id/documents')
  @uploadDocument()
  @Bind(Param('id'), Req(), UploadedFile())
  addDocument(id, req, file) {
    return this.loansService.addDocument(req.user.id, id, file);
  }

  @Get(':id/documents/:docId')
  @Bind(Param('id'), Param('docId'), Req(), Res())
  async downloadDocument(id, docId, req, res) {
    const document = await this.loansService.getDocument(
      req.user.id,
      id,
      docId,
    );
    const safeName = document.originalName
      .replace(/[^\x20-\x7e]|["\\;]/g, '_')
      .slice(0, 180);
    const encodedName = encodeURIComponent(document.originalName).replace(
      /['()*]/g,
      (character) =>
        `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    res.setHeader('Content-Type', document.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName || 'document'}"; filename*=UTF-8''${encodedName}`,
    );
    res.setHeader('Content-Length', document.buffer.length);
    return res.end(document.buffer);
  }

  @Post(':id/installments/:installmentId/pay')
  @Bind(Param('id'), Param('installmentId'), Req(), Body())
  pay(id, installmentId, req, body) {
    return this.loansService.payInstallment(
      req.user.id,
      id,
      installmentId,
      body?.walletId,
    );
  }
}
