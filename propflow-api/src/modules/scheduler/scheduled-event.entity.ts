import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';
import { Obligation } from '../obligations/obligation.entity';

export type PaymentStatus = 'upcoming' | 'paid' | 'missed' | 'partial' | 'cancelled' | 'disputed';

@Entity('scheduled_events')
export class ScheduledEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'obligation_id' })
  obligationId: string;

  @Column({ name: 'due_date', type: 'date' })
  dueDate: Date;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  amount: string | null;

  @Column({
    type: 'enum',
    enum: ['upcoming', 'paid', 'missed', 'partial', 'cancelled', 'disputed'],
    default: 'upcoming',
  })
  status: PaymentStatus;

  @Column({ name: 'paid_at', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'paid_amount', type: 'numeric', precision: 12, scale: 2, nullable: true })
  paidAmount: string | null;

  @Column({ nullable: true })
  notes: string | null;

  @Column({ name: 'idempotency_key', unique: true })
  idempotencyKey: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;

  @ManyToOne(() => Obligation, { eager: false })
  @JoinColumn({ name: 'obligation_id' })
  obligation: Obligation;
}
