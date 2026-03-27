import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { REMINDER_QUEUE } from '../modules/scheduler/scheduler.service';
import { ScheduledEvent }   from '../modules/scheduler/scheduled-event.entity';
import { Obligation }       from '../modules/obligations/obligation.entity';
import { NotificationsService } from '../modules/notifications/notifications.service';
import { RecurrenceService }    from '../modules/recurrence/recurrence.service';

@Processor(REMINDER_QUEUE, { concurrency: 5 })
@Injectable()
export class ReminderWorker extends WorkerHost {
  private readonly logger = new Logger(ReminderWorker.name);

  constructor(
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
    @InjectRepository(Obligation)     private obligations: Repository<Obligation>,
    private readonly notifications: NotificationsService,
    private readonly recurrence: RecurrenceService,
  ) { super(); }

  async process(job: Job) {
    this.logger.debug(`Processing job: ${job.name} #${job.id}`);

    switch (job.name) {
      case 'fire-reminder':
        return this.handleFireReminder(job.data);
      case 'materialise':
        return this.handleMaterialise(job.data);
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async handleFireReminder({ eventId, offsetId }: { eventId: string; offsetId: string }) {
    const event = await this.events.findOne({
      where: { id: eventId },
      relations: [
        'obligation', 'obligation.property',
        'obligation.recurrenceRule', 'obligation.recurrenceRule.reminderOffsets',
      ],
    });

    if (!event) return this.logger.warn(`Event not found: ${eventId}`);
    if (event.status === 'paid' || event.status === 'cancelled') return;

    const offset = event.obligation.recurrenceRule?.reminderOffsets?.find(r => r.id === offsetId);
    if (!offset) return;

    await this.notifications.dispatch({
      orgId:       event.orgId,
      obligationId: event.obligation.id,
      eventId:      event.id,
      channels:     offset.channels,
      title:        this.buildTitle(event.obligation, offset.offsetDays),
      body:         this.buildBody(event),
      idempotencyKey: `notif:${eventId}:${offsetId}:${new Date().toISOString().slice(0,10)}`,
    });
  }

  private async handleMaterialise({ obligationId }: { obligationId: string }) {
    const obligation = await this.obligations.findOne({
      where: { id: obligationId },
      relations: ['recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });
    if (!obligation) return;
    const n = await this.recurrence.materialize(obligation, 90);
    this.logger.log(`Materialised ${n} events for obligation ${obligationId}`);
  }

  private buildTitle(obligation: Obligation, offsetDays: number): string {
    if (offsetDays < 0) return `Due in ${Math.abs(offsetDays)} days: ${obligation.name}`;
    if (offsetDays === 0) return `Due today: ${obligation.name}`;
    return `Overdue (${offsetDays}d): ${obligation.name}`;
  }

  private buildBody(event: ScheduledEvent): string {
    const prop = event.obligation?.property;
    const addr = prop ? `${prop.addressLine1}, ${prop.postcode}` : 'your property';
    const amt  = event.amount ? ` – £${event.amount.toFixed(2)}` : '';
    return `${event.obligation.name}${amt} due at ${addr}`;
  }
}