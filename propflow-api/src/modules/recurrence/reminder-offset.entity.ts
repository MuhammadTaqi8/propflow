import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { RecurrenceRule } from './recurrence-rule.entity';

export type NotificationChannel = 'push' | 'email' | 'sms' | 'in_app';

@Entity('reminder_offsets')
export class ReminderOffset {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'recurrence_rule_id' })
  recurrenceRuleId: string;

  @Column({ name: 'offset_days', type: 'int' })
  offsetDays: number;

  @Column({ nullable: true })
  label: string | null;

  @Column({
    type: 'enum',
    enum: ['push', 'email', 'sms', 'in_app'],
    array: true,
    default: ['push', 'in_app'],
  })
  channels: NotificationChannel[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @ManyToOne(() => RecurrenceRule, r => r.reminderOffsets, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'recurrence_rule_id' })
  recurrenceRule: RecurrenceRule;
}
