import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  UpdateDateColumn, ManyToOne, JoinColumn,
} from 'typeorm';
import { User } from './user.entity';
import { Organisation } from '../organisations/organisation.entity';

export type UserRole = 'owner' | 'admin' | 'manager' | 'viewer' | 'accountant';

@Entity('org_memberships')
export class OrgMembership {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ type: 'enum', enum: ['owner', 'admin', 'manager', 'viewer', 'accountant'], default: 'viewer' })
  role: UserRole;

  @Column({ name: 'invited_by', nullable: true })
  invitedBy: string | null;

  @Column({ name: 'accepted_at', nullable: true })
  acceptedAt: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;

  @ManyToOne(() => User, u => u.memberships)
  @JoinColumn({ name: 'user_id' })
  user: User;
}
