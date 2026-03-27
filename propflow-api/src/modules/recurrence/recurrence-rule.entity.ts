import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToMany,
} from 'typeorm';
import { ReminderOffset } from './reminder-offset.entity';

export enum RecurrenceType {
  ONE_OFF             = 'one_off',
  FIXED_DAY_OF_MONTH  = 'fixed_day_of_month',
  INTERVAL_DAYS       = 'interval_days',
  INTERVAL_MONTHS     = 'interval_months',
  INTERVAL_YEARS      = 'interval_years',
  COUNCIL_TAX_YEAR    = 'council_tax_year',
  LEASEHOLD_QUARTERLY = 'leasehold_quarterly',
  ANNUAL_ON_DATE      = 'annual_on_date',
}

@Entity('recurrence_rules')
export class RecurrenceRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'recurrence_type',
    type: 'enum',
    enum: RecurrenceType,
  })
  recurrenceType: RecurrenceType;

  @Column({ name: 'day_of_month', type: 'smallint', nullable: true })
  dayOfMonth: number | null;

  @Column({ name: 'interval_value', type: 'smallint', nullable: true })
  intervalValue: number | null;

  @Column({ name: 'active_months', type: 'smallint', array: true, nullable: true })
  activeMonths: number[] | null;

  @Column({ name: 'start_date', type: 'date' })
  startDate: Date;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate: Date | null;

  @Column({ name: 'exception_dates', type: 'date', array: true, default: [] })
  exceptionDates: Date[];

  @Column({ nullable: true })
  description: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToMany(() => ReminderOffset, r => r.recurrenceRule, { cascade: true, eager: false })
  reminderOffsets: ReminderOffset[];
}
