import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, DeleteDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { Organisation } from '../organisations/organisation.entity';

export type PropertyType = 'house' | 'flat' | 'hmo' | 'commercial' | 'land';
export type Tenure = 'freehold' | 'leasehold' | 'share_of_freehold' | 'commonhold';
export type PropertyStatus = 'owner_occupied' | 'let' | 'vacant' | 'under_renovation' | 'sold';

@Entity('properties')
export class Property {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'address_line1' })
  addressLine1: string;

  @Column({ name: 'address_line2', nullable: true })
  addressLine2: string | null;

  @Column()
  city: string;

  @Column({ nullable: true })
  county: string | null;

  @Column()
  postcode: string;

  @Column({ length: 2, default: 'GB' })
  country: string;

  @Column({ name: 'property_type', type: 'enum', enum: ['house', 'flat', 'hmo', 'commercial', 'land'] })
  propertyType: PropertyType;

  @Column({ type: 'enum', enum: ['freehold', 'leasehold', 'share_of_freehold', 'commonhold'] })
  tenure: Tenure;

  @Column({ type: 'enum', enum: ['owner_occupied', 'let', 'vacant', 'under_renovation', 'sold'], default: 'let' })
  status: PropertyStatus;

  @Column({ type: 'smallint', nullable: true })
  bedrooms: number | null;

  @Column({ name: 'purchase_price', type: 'numeric', precision: 14, scale: 2, nullable: true })
  purchasePrice: string | null;

  @Column({ name: 'purchase_date', type: 'date', nullable: true })
  purchaseDate: string | null;

  @Column({ name: 'current_valuation', type: 'numeric', precision: 14, scale: 2, nullable: true })
  currentValuation: string | null;

  @Column({ name: 'valuation_date', type: 'date', nullable: true })
  valuationDate: string | null;

  @Column({ name: 'ownership_notes', nullable: true })
  ownershipNotes: string | null;

  @Column({ name: 'company_owned', default: false })
  companyOwned: boolean;

  @Column({ name: 'lease_expiry_date', type: 'date', nullable: true })
  leaseExpiryDate: string | null;

  @Column({ name: 'service_charge_pa', type: 'numeric', precision: 10, scale: 2, nullable: true })
  serviceChargePa: string | null;

  @Column({ name: 'ground_rent_pa', type: 'numeric', precision: 10, scale: 2, nullable: true })
  groundRentPa: string | null;

  @Column({ name: 'is_hmo', default: false })
  isHmo: boolean;

  @Column({ name: 'hmo_max_occupants', type: 'smallint', nullable: true })
  hmoMaxOccupants: number | null;

  @Column({ nullable: true })
  notes: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;
}
