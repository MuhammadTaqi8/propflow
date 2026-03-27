import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToOne, JoinColumn,
} from 'typeorm';
import { Obligation } from './obligation.entity';

@Entity('compliance_certificates')
export class ComplianceCertificate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'obligation_id', unique: true })
  obligationId: string;

  @Column({ name: 'certificate_type' })
  certificateType: string;

  @Column({ name: 'certificate_number', nullable: true })
  certificateNumber: string | null;

  @Column({ name: 'issue_date', type: 'date' })
  issueDate: string;

  @Column({ name: 'expiry_date', type: 'date' })
  expiryDate: string;

  @Column({ name: 'issued_by', nullable: true })
  issuedBy: string | null;

  @Column({ name: 'gas_safe_reg_number', nullable: true })
  gasSafeRegNumber: string | null;

  @Column({ name: 'epc_rating', length: 1, nullable: true })
  epcRating: string | null;

  @Column({ name: 'epc_potential_rating', length: 1, nullable: true })
  epcPotentialRating: string | null;

  @Column({ name: 'remedial_deadline', type: 'date', nullable: true })
  remedialDeadline: string | null;

  @Column({ name: 'remedial_completed', default: false, nullable: true })
  remedialCompleted: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToOne(() => Obligation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'obligation_id' })
  obligation: Obligation;
}
