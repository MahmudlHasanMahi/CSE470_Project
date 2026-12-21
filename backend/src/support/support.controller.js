import {
    Controller, Dependencies, Bind, Get, Post, Patch,
    Req, Res, Body, Param, Query, UploadedFile, UseInterceptors,
  } from '@nestjs/common';
  import { FileInterceptor } from '@nestjs/platform-express';
  import { SupportService } from './support.service';
  
  const uid = (req) => req.user.id;
  const UPLOAD_OPTIONS = { limits: { fileSize: 5 * 1024 * 1024 } }; // 5 MB
  
  @Controller('support')
  @Dependencies(SupportService)
  export class SupportController {
    constructor(service) {
      this.service = service;
    }
  
    @Get('tickets')
    @Bind(Req(), Query())
    list(req, query) {
      return this.service.list(uid(req), query);
    }
  
    @Post('tickets')
    @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
    @Bind(Req(), Body(), UploadedFile())
    create(req, body, file) {
      return this.service.createTicket(uid(req), body, file);
    }
  
    @Get('tickets/:id')
    @Bind(Req(), Param('id'))
    get(req, id) {
      return this.service.getTicket(uid(req), id);
    }
  
    @Post('tickets/:id/messages')
    @UseInterceptors(FileInterceptor('file', UPLOAD_OPTIONS))
    @Bind(Req(), Param('id'), Body(), UploadedFile())
    send(req, id, body, file) {
      return this.service.addMessage(uid(req), id, body, file);
    }
  
    @Patch('tickets/:id/status')
    @Bind(Req(), Param('id'), Body())
    setStatus(req, id, body) {
      return this.service.setStatus(uid(req), id, body.status, body.note);
    }
  
    @Get('unread-count')
    @Bind(Req())
    unreadCount(req) {
      return this.service.unreadCount(uid(req));
    }
  
    @Get('my-transactions')
    @Bind(Req())
    myTransactions(req) {
      return this.service.myTransactions(uid(req));
    }
  
    @Get('attachments/:messageId')
    @Bind(Req(), Param('messageId'), Res())
    async attachment(req, messageId, res) {
      const file = await this.service.getAttachment(uid(req), messageId);
      res.type(file.type);
      res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.name)}"`);
      res.sendFile(file.path);
    }
  }