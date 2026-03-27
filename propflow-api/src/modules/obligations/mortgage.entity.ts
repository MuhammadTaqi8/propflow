import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToOne, JoinColumn,
} from 'typeorm';
import { Obligation } from './obligation.entity';

@Entity('mortgages')
export class Mortgage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'obligation_id', unique: true })
  obligationId: string;

  @Column({ name: 'lender_name' })
  lenderName: string;

  @Column({ name: 'account_number', nullable: true })
  accountNumber: string | null;

  @Column({ name: 'product_type', nullable: true })
  productType: string | null;

  @Column({ name: 'is_interest_only', default: false })
  isInterestOnly: boolean;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  principal: string;

  @Column({ name: 'current_balance', type: 'numeric', precision: 14, scale: 2, nullable: true })
  currentBalance: string | null;

  @Column({ name: 'interest_rate', type: 'numeric', precision: 6, scale: 4 })
  interestRate: string;

  @Column({ name: 'rate_type', nullable: true })
  rateType: string | null;

  @Column({ name: 'monthly_payment', type: 'numeric', precision: 10, scale: 2 })
  monthlyPayment: string;

  @Column({ name: 'direct_debit_day', type: 'smallint' })
  directDebitDay: number;

  @Column({ name: 'start_date', type: 'date' })
  startDate: string;

  @Column({ name: 'fixed_rate_end_date', type: 'date', nullable: true })
  fixedRateEndDate: string | null;

  @Column({ name: 'term_end_date', type: 'date' })
  termEndDate: string;

  @Column({ name: 'early_repayment_charge_ends', type: 'date', nullable: true })
  earlyRepaymentChargeEnds: string | null;

  @Column({ name: 'svr_rate', type: 'numeric', precision: 6, scale: 4, nullable: true })
  svrRate: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToOne(() => Obligation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'obligation_id' })
  obligation: Obligation;
}
