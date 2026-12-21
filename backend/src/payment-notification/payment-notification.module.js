import { Module } from '@nestjs/common';
import { PaymentNotificationController } from './payment-notification.controller';
import { PaymentNotificationService } from './payment-notification.service';

@Module({
  controllers: [PaymentNotificationController],
  providers: [PaymentNotificationService],
  exports: [PaymentNotificationService],
})
export class PaymentNotificationModule {}