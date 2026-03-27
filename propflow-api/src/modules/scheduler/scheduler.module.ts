import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Obligation } from '../obligations/obligation.entity';
import { ScheduledEvent } from './scheduled-event.entity';
import { SchedulerService, REMINDER_QUEUE, NOTIFICATION_QUEUE } from './scheduler.service';
import { RecurrenceModule } from '../recurrence/recurrence.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Obligation, ScheduledEvent]),
    BullModule.registerQueue(
      { name: REMINDER_QUEUE },
      { name: NOTIFICATION_QUEUE },
    ),
    RecurrenceModule,
  ],
  providers: [SchedulerService],
  exports: [SchedulerService, BullModule],
})
export class SchedulerModule {}
