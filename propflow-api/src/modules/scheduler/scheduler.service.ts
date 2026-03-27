import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Obligation } from '../obligations/obligation.entity';
import { ScheduledEvent } from './scheduled-event.entity';
import { RecurrenceService } from '../recurrence/recurrence.service';
import { addDays } from 'date-fns';

export const REMINDER_QUEUE    = 'reminder-dispatch';
export const NOTIFICATION_QUEUE = 'notification-send';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);

  constructor(
    @InjectRepository(Obligation)     private obligations: Repository<Obligation>,
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
    @InjectQueue(REMINDER_QUEUE)      private reminderQueue: Queue,
    @InjectQueue(NOTIFICATION_QUEUE)  private notifQueue: Queue,
    private readonly recurrence: RecurrenceService,
  ) {}

  /**
   * Daily: runs at 00:05 UTC.
   * 1. Materialises events for the next 90 days across all active obligations.
   * 2. Enqueues reminder jobs for events with matching reminder offsets.
   */
  @Cron('5 0 * * *', { name: 'daily-reminder-scan', timeZone: 'UTC' })
  async dailyScan() {
    this.logger.log('Starting daily reminder scan');
    const start = Date.now();

    // Materialise upcoming events
    const active = await this.obligations.find({
      where: { isActive: true, deletedAt: null },
      relations: ['recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });

    let totalCreated = 0;
    for (const obl of active) {
      try {
        const n = await this.recurrence.materialize(obl, 90);
        totalCreated += n;
      } catch (err) {
        this.logger.error(`Failed to materialize obligation ${obl.id}`, err);
      }
    }

    // Find events where a reminder should fire today
    const today = new Date();
    const horizon = addDays(today, 90);

    const upcoming = await this.events
      .createQueryBuilder('se')
      .innerJoinAndSelect('se.obligation', 'o')
      .innerJoinAndSelect('o.recurrenceRule', 'rr')
      .innerJoinAndSelect('rr.reminderOffsets', 'ro')
      .where('se.status = :status', { status: 'upcoming' })
      .andWhere('se.dueDate BETWEEN :today AND :horizon', { today, horizon })
      .getMany();

    let enqueued = 0;
    for (const event of upcoming) {
      const offsets = event.obligation?.recurrenceRule?.reminderOffsets ?? [];
      for (const offset of offsets) {
        const fireDate = addDays(event.dueDate, offset.offsetDays);
        if (
          fireDate.toDateString() === today.toDateString()
        ) {
          await this.reminderQueue.add(
            'fire-reminder',
            { eventId: event.id, offsetId: offset.id },
            { jobId: `reminder:${event.id}:${offset.id}:${today.toISOString().slice(0,10)}` },
          );
          enqueued++;
        }
      }
    }

    this.logger.log(`Daily scan done: ${totalCreated} events created, ${enqueued} reminders enqueued (${Date.now() - start}ms)`);
  }

  /** Called immediately when an obligation is created or updated */
  async triggerMaterialise(obligationId: string) {
    await this.reminderQueue.add('materialise', { obligationId }, {
      jobId: `materialise:${obligationId}:${Date.now()}`,
      delay: 0,
    });
  }
}