import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, DeleteDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';
import { Property } from '../properties/property.entity';
import { RecurrenceRule } from '../recurrence/recurrence-rule.entity';

export type ObligationCategory =
  | 'mortgage' | 'council_tax'
  | 'utility_gas' | 'utility_electricity' | 'utility_water' | 'utility_broadband' | 'utility_other'
  | 'ground_rent' | 'service_charge'
  | 'insurance_landlord' | 'insurance_buildings' | 'insurance_contents' | 'insurance_rent_guarantee'
  | 'compliance_gas_safety' | 'compliance_eicr' | 'compliance_epc'
  | 'licence_hmo' | 'licence_selective' | 'licence_additional'
  | 'maintenance_contract' | 'other';

@Entity('obligations')
export class Obligation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'property_id' })
  propertyId: string;

  @Column({ type: 'enum', enum: [
    'mortgage', 'council_tax',
    'utility_gas', 'utility_electricity', 'utility_water', 'utility_broadband', 'utility_other',
    'ground_rent', 'service_charge',
    'insurance_landlord', 'insurance_buildings', 'insurance_contents', 'insurance_rent_guarantee',
    'compliance_gas_safety', 'compliance_eicr', 'compliance_epc',
    'licence_hmo', 'licence_selective', 'licence_additional',
    'maintenance_contract', 'other',
  ]})
  category: ObligationCategory;

  @Column()
  name: string;

  @Column({ nullable: true })
  description: string | null;

  @Column({ name: 'recurrence_rule_id', nullable: true })
  recurrenceRuleId: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  amount: string | null;

  @Column({ length: 3, default: 'GBP' })
  currency: string;

  @Column({ name: 'next_due_date', type: 'date', nullable: true })
  nextDueDate: string | null;

  @Column({ name: 'expiry_date', type: 'date', nullable: true })
  expiryDate: string | null;

  @Column({ name: 'renewal_notice_days', type: 'smallint', default: 30 })
  renewalNoticeDays: number;

  @Column({ name: 'payment_method', nullable: true })
  paymentMethod: string | null;

  @Column({ name: 'reference_number', nullable: true })
  referenceNumber: string | null;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @Column({ name: 'paused_until', type: 'date', nullable: true })
  pausedUntil: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;

  @ManyToOne(() => Property)
  @JoinColumn({ name: 'property_id' })
  property: Property;

  @ManyToOne(() => RecurrenceRule, { nullable: true, eager: false })
  @JoinColumn({ name: 'recurrence_rule_id' })
  recurrenceRule: RecurrenceRule | null;
}
