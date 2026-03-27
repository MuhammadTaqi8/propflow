import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';
import { User } from '../users/user.entity';

export type NotificationChannel = 'push' | 'email' | 'sms' | 'in_app';
export type NotificationStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed' | 'suppressed';

@Entity('notification_logs')
export class NotificationLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'scheduled_event_id', nullable: true })
  scheduledEventId: string | null;

  @Column({ name: 'obligation_id', nullable: true })
  obligationId: string | null;

  @Column({ type: 'enum', enum: ['push', 'email', 'sms', 'in_app'] })
  channel: NotificationChannel;

  @Column({ type: 'enum', enum: ['pending', 'sent', 'delivered', 'read', 'failed', 'suppressed'], default: 'pending' })
  status: NotificationStatus;

  @Column({ nullable: true })
  subject: string | null;

  @Column({ name: 'body_preview', nullable: true })
  bodyPreview: string | null;

  @Column({ name: 'provider_message_id', nullable: true })
  providerMessageId: string | null;

  @Column({ name: 'sent_at', nullable: true })
  sentAt: Date | null;

  @Column({ name: 'delivered_at', nullable: true })
  deliveredAt: Date | null;

  @Column({ name: 'read_at', nullable: true })
  readAt: Date | null;

  @Column({ name: 'failed_at', nullable: true })
  failedAt: Date | null;

  @Column({ name: 'failure_reason', nullable: true })
  failureReason: string | null;

  @Column({ name: 'attempt_count', type: 'smallint', default: 0 })
  attemptCount: number;

  @Column({ name: 'next_retry_at', nullable: true })
  nextRetryAt: Date | null;

  @Column({ name: 'idempotency_key', unique: true })
  idempotencyKey: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;
}
