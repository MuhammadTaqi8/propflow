import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';

export type OrgPlan = 'free' | 'starter' | 'pro' | 'agency';

@Entity('organisations')
export class Organisation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  name: string;

  @Column({ unique: true })
  slug: string;

  @Column({ type: 'enum', enum: ['free', 'starter', 'pro', 'agency'], default: 'free' })
  plan: OrgPlan;

  @Column({ default: 'Europe/London' })
  timezone: string;

  @Column({ name: 'default_currency', length: 3, default: 'GBP' })
  defaultCurrency: string;

  @Column({ type: 'jsonb', default: {} })
  settings: Record<string, unknown>;

  @Column({ name: 'billing_email', nullable: true })
  billingEmail: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}
