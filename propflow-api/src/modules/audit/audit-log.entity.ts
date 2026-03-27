import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';
import { User } from '../users/user.entity';

export type AuditAction =
  | 'login' | 'logout' | 'password_change'
  | 'org_member_added' | 'org_member_removed' | 'org_member_role_changed'
  | 'property_created' | 'property_updated' | 'property_deleted'
  | 'obligation_created' | 'obligation_updated' | 'obligation_deleted'
  | 'payment_marked_paid' | 'payment_marked_missed'
  | 'document_uploaded' | 'document_deleted'
  | 'notification_preference_changed'
  | 'data_export_requested' | 'account_deletion_requested';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id', nullable: true })
  orgId: string | null;

  @Column({ name: 'user_id', nullable: true })
  userId: string | null;

  @Column({ type: 'enum', enum: [
    'login', 'logout', 'password_change',
    'org_member_added', 'org_member_removed', 'org_member_role_changed',
    'property_created', 'property_updated', 'property_deleted',
    'obligation_created', 'obligation_updated', 'obligation_deleted',
    'payment_marked_paid', 'payment_marked_missed',
    'document_uploaded', 'document_deleted',
    'notification_preference_changed',
    'data_export_requested', 'account_deletion_requested',
  ]})
  action: AuditAction;

  @Column({ name: 'entity_type', nullable: true })
  entityType: string | null;

  @Column({ name: 'entity_id', nullable: true })
  entityId: string | null;

  @Column({ name: 'old_values', type: 'jsonb', nullable: true })
  oldValues: Record<string, unknown> | null;

  @Column({ name: 'new_values', type: 'jsonb', nullable: true })
  newValues: Record<string, unknown> | null;

  @Column({ name: 'ip_address', type: 'inet', nullable: true })
  ipAddress: string | null;

  @Column({ name: 'user_agent', nullable: true })
  userAgent: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @ManyToOne(() => Organisation, { nullable: true })
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'user_id' })
  user: User | null;
}
