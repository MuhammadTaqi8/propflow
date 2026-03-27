import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, OneToOne, JoinColumn,
} from 'typeorm';
import { Obligation } from './obligation.entity';

@Entity('property_licences')
export class PropertyLicence {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'obligation_id', unique: true })
  obligationId: string;

  @Column({ name: 'licence_type' })
  licenceType: string;

  @Column({ name: 'licence_number', nullable: true })
  licenceNumber: string | null;

  @Column({ name: 'issuing_authority' })
  issuingAuthority: string;

  @Column({ name: 'granted_date', type: 'date' })
  grantedDate: string;

  @Column({ name: 'expiry_date', type: 'date' })
  expiryDate: string;

  @Column({ nullable: true })
  conditions: string | null;

  @Column({ name: 'renewal_window_days', type: 'smallint', default: 90 })
  renewalWindowDays: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @OneToOne(() => Obligation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'obligation_id' })
  obligation: Obligation;
}
