import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToOne, JoinColumn,
} from 'typeorm';
import { Obligation } from './obligation.entity';

@Entity('council_tax_accounts')
export class CouncilTaxAccount {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'obligation_id', unique: true })
  obligationId: string;

  @Column({ name: 'local_authority' })
  localAuthority: string;

  @Column({ length: 1, nullable: true })
  band: string | null;

  @Column({ name: 'annual_amount', type: 'numeric', precision: 10, scale: 2 })
  annualAmount: string;

  @Column({ name: 'financial_year', type: 'smallint' })
  financialYear: number;

  @Column({ name: 'instalment_count', type: 'smallint', default: 10 })
  instalmentCount: number;

  @Column({ name: 'instalment_day', type: 'smallint', default: 1 })
  instalmentDay: number;

  @Column({ name: 'is_direct_debit', default: true })
  isDirectDebit: boolean;

  @Column({ name: 'reference_number', nullable: true })
  referenceNumber: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToOne(() => Obligation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'obligation_id' })
  obligation: Obligation;
}
