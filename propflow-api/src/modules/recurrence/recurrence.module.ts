import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RecurrenceRule } from './recurrence-rule.entity';
import { ReminderOffset } from './reminder-offset.entity';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { RecurrenceService } from './recurrence.service';

@Module({
  imports: [TypeOrmModule.forFeature([RecurrenceRule, ReminderOffset, ScheduledEvent])],
  providers: [RecurrenceService],
  exports: [RecurrenceService],
})
export class RecurrenceModule {}
