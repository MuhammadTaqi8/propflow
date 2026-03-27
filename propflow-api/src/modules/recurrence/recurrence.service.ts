import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import {
  addDays,
  addMonths,
  addYears,
  startOfMonth,
  endOfMonth,
  getDate,
  setDate,
  isAfter,
  isBefore,
  isEqual,
  parseISO,
  format,
  eachMonthOfInterval,
} from 'date-fns';
import { RecurrenceRule, RecurrenceType } from './recurrence-rule.entity';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { Obligation } from '../obligations/obligation.entity';
import { createHash } from 'crypto';

// UK Leasehold Quarter Days (English law)
const QUARTER_DAYS: [number, number][] = [
  [3, 25], // 25 March
  [6, 24], // 24 June
  [9, 29], // 29 September
  [12, 25], // 25 December
];

export interface SchedulePreview {
  dueDate: string;
  reminderDates: Array<{ date: string; offsetDays: number; label: string }>;
}

@Injectable()
export class RecurrenceService {
  private readonly logger = new Logger(RecurrenceService.name);

  constructor(
    @InjectRepository(RecurrenceRule) private rules: Repository<RecurrenceRule>,
    @InjectRepository(ScheduledEvent)
    private events: Repository<ScheduledEvent>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Preview next N due dates for a recurrence rule (used by the API endpoint).
   * Does NOT write to the database.
   */
  preview(rule: RecurrenceRule, count = 12): SchedulePreview[] {
    const dates = this.expandDates(rule, rule.startDate, count);
    return dates.map((d) => ({
      dueDate: format(d, 'yyyy-MM-dd'),
      reminderDates: (rule.reminderOffsets ?? []).map((ro) => ({
        date: format(addDays(d, ro.offsetDays), 'yyyy-MM-dd'),
        offsetDays: ro.offsetDays,
        label: ro.label ?? this.defaultOffsetLabel(ro.offsetDays),
      })),
    }));
  }

  /**
   * Materialise scheduled events for an obligation from today + lookAheadDays.
   * Idempotent: skips events that already have a matching idempotency_key.
   */
  async materialize(
    obligation: Obligation,
    lookAheadDays = 90,
  ): Promise<number> {
    const rule = obligation.recurrenceRule;
    if (!rule) return 0;

    const from = new Date();
    const to = addDays(from, lookAheadDays);
    const dates = this.expandDates(rule, from, undefined, to);

    let created = 0;
    for (const d of dates) {
      const key = this.idempotencyKey(obligation.id, d, 0);
      const exists = await this.events.findOne({
        where: { idempotencyKey: key },
      });
      if (exists) continue;

      const event = this.events.create({
        orgId: obligation.orgId,
        obligationId: obligation.id,
        dueDate: d,
        amount: obligation.amount,
        status: 'upcoming',
        idempotencyKey: key,
      });
      await this.events.save(event);
      created++;
    }

    return created;
  }

  /**
   * Core expansion: given a rule and bounds, emit all due dates.
   */
  private expandDates(
    rule: RecurrenceRule,
    from: Date,
    count?: number,
    to?: Date,
  ): Date[] {
    const results: Date[] = [];
    const exclusions = new Set(
      (rule.exceptionDates ?? []).map((d) => format(d, 'yyyy-MM-dd')),
    );

    const addIfValid = (d: Date) => {
      if (isBefore(d, rule.startDate)) return;
      if (rule.endDate && isAfter(d, rule.endDate)) return;
      if (to && isAfter(d, to)) return;
      if (!isBefore(d, from) || isEqual(d, from)) {
        const key = format(d, 'yyyy-MM-dd');
        if (!exclusions.has(key)) results.push(new Date(d));
      }
    };

    switch (rule.recurrenceType) {
      case RecurrenceType.ONE_OFF: {
        addIfValid(rule.startDate);
        break;
      }

      case RecurrenceType.FIXED_DAY_OF_MONTH: {
        // e.g. 1st of every month starting from startDate
        const day = rule.dayOfMonth ?? 1;
        let cursor = setDate(startOfMonth(from), Math.min(day, 28));
        while (
          (!count || results.length < count) &&
          (!to || !isAfter(cursor, to))
        ) {
          addIfValid(cursor);
          cursor = setDate(addMonths(cursor, 1), Math.min(day, 28));
        }
        break;
      }

      case RecurrenceType.INTERVAL_MONTHS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while (
          (!count || results.length < count) &&
          (!to || !isAfter(cursor, to))
        ) {
          addIfValid(cursor);
          cursor = addMonths(cursor, interval);
        }
        break;
      }

      case RecurrenceType.INTERVAL_YEARS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while (
          (!count || results.length < count) &&
          (!to || !isAfter(cursor, to))
        ) {
          addIfValid(cursor);
          cursor = addYears(cursor, interval);
        }
        break;
      }

      case RecurrenceType.INTERVAL_DAYS: {
        const interval = rule.intervalValue ?? 1;
        let cursor = rule.startDate;
        while (
          (!count || results.length < count) &&
          (!to || !isAfter(cursor, to))
        ) {
          addIfValid(cursor);
          cursor = addDays(cursor, interval);
        }
        break;
      }

      case RecurrenceType.ANNUAL_ON_DATE: {
        // Same month/day each year
        const month = rule.startDate.getMonth();
        const day = rule.startDate.getDate();
        let year = from.getFullYear();
        while (!count || results.length < count) {
          const d = new Date(year, month, day);
          if (to && isAfter(d, to)) break;
          addIfValid(d);
          year++;
        }
        break;
      }

      case RecurrenceType.COUNCIL_TAX_YEAR: {
        /**
         * UK council tax: payments typically Apr–Jan (10 months)
         * or Apr–Mar (12 months), on a fixed day of the month.
         * rule.activeMonths = [4,5,6,7,8,9,10,11,12,1] for default 10-month
         * rule.dayOfMonth = 1 (or 15 or 25)
         */
        const activeMonths = new Set(
          rule.activeMonths ?? [4, 5, 6, 7, 8, 9, 10, 11, 12, 1],
        );
        const day = rule.dayOfMonth ?? 1;
        const yearStart = rule.startDate.getFullYear();
        const yearEnd = (rule.endDate ?? addYears(new Date(), 2)).getFullYear();

        for (let y = yearStart; y <= yearEnd; y++) {
          for (let m = 1; m <= 12; m++) {
            if (!activeMonths.has(m)) continue;
            const d = new Date(y, m - 1, Math.min(day, 28));
            if (to && isAfter(d, to)) break;
            addIfValid(d);
          }
        }
        break;
      }

      case RecurrenceType.LEASEHOLD_QUARTERLY: {
        // English Quarter Days
        let year = from.getFullYear() - 1;
        while (!count || results.length < count) {
          for (const [month, day] of QUARTER_DAYS) {
            const d = new Date(year, month - 1, day);
            if (to && isAfter(d, to)) return results;
            addIfValid(d);
          }
          year++;
          if (year > from.getFullYear() + 20) break; // safety
        }
        break;
      }

      default:
        this.logger.warn(`Unknown recurrenceType: ${rule.recurrenceType}`);
    }

    return results.slice(0, count ?? results.length);
  }

  private idempotencyKey(
    obligationId: string,
    date: Date,
    offsetDays: number,
  ): string {
    return createHash('sha256')
      .update(`${obligationId}::${format(date, 'yyyy-MM-dd')}::${offsetDays}`)
      .digest('hex');
  }

  private defaultOffsetLabel(offsetDays: number): string {
    if (offsetDays === 0) return 'On due date';
    if (offsetDays > 0) return `${offsetDays} days overdue`;
    return `${Math.abs(offsetDays)} days before due`;
  }
}
