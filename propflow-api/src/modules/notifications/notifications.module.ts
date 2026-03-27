import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { NotificationLog } from './notification-log.entity';
import { NotificationPreference } from './notification-preference.entity';
import { PushToken } from './push-token.entity';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NOTIFICATION_QUEUE } from '../scheduler/scheduler.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([NotificationLog, NotificationPreference, PushToken]),
    BullModule.registerQueue({ name: NOTIFICATION_QUEUE }),
  ],
  providers: [NotificationsService],
  controllers: [NotificationsController],
  exports: [NotificationsService],
})
export class NotificationsModule {}
