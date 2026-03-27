import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  DeleteDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';
import { User } from '../users/user.entity';

export type DocumentType =
  | 'mortgage_offer' | 'gas_certificate' | 'eicr_report' | 'epc_certificate'
  | 'hmo_licence' | 'insurance_policy' | 'council_tax_bill' | 'utility_bill'
  | 'lease' | 'tenancy_agreement' | 'other';

@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'property_id', nullable: true })
  propertyId: string | null;

  @Column({ name: 'obligation_id', nullable: true })
  obligationId: string | null;

  @Column({ name: 'uploaded_by' })
  uploadedBy: string;

  @Column({
    name: 'document_type',
    type: 'enum',
    enum: ['mortgage_offer', 'gas_certificate', 'eicr_report', 'epc_certificate',
           'hmo_licence', 'insurance_policy', 'council_tax_bill', 'utility_bill',
           'lease', 'tenancy_agreement', 'other'],
    default: 'other',
  })
  documentType: DocumentType;

  @Column({ name: 'file_name' })
  fileName: string;

  @Column({ name: 's3_key' })
  s3Key: string;

  @Column({ name: 'content_type' })
  contentType: string;

  @Column({ name: 'file_size_bytes', type: 'bigint' })
  fileSizeBytes: number;

  @Column({ name: 'valid_from', type: 'date', nullable: true })
  validFrom: string | null;

  @Column({ name: 'valid_until', type: 'date', nullable: true })
  validUntil: string | null;

  @Column({ nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'uploaded_by' })
  uploader: User;
}
