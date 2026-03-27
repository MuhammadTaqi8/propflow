import {
  Entity, PrimaryGeneratedColumn, Column, ManyToOne, JoinColumn,
} from 'typeorm';
import { User } from '../users/user.entity';
import { Organisation } from '../organisations/organisation.entity';

@Entity('notification_preferences')
export class NotificationPreference {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'org_id' })
  orgId: string;

  @Column({ name: 'mortgage_push', default: true })
  mortgagePush: boolean;

  @Column({ name: 'mortgage_email', default: true })
  mortgageEmail: boolean;

  @Column({ name: 'council_tax_push', default: true })
  councilTaxPush: boolean;

  @Column({ name: 'council_tax_email', default: true })
  councilTaxEmail: boolean;

  @Column({ name: 'utilities_push', default: true })
  utilitiesPush: boolean;

  @Column({ name: 'utilities_email', default: false })
  utilitiesEmail: boolean;

  @Column({ name: 'compliance_push', default: true })
  compliancePush: boolean;

  @Column({ name: 'compliance_email', default: true })
  complianceEmail: boolean;

  @Column({ name: 'licences_push', default: true })
  licencesPush: boolean;

  @Column({ name: 'licences_email', default: true })
  licencesEmail: boolean;

  @Column({ name: 'insurance_push', default: true })
  insurancePush: boolean;

  @Column({ name: 'insurance_email', default: false })
  insuranceEmail: boolean;

  @Column({ name: 'tasks_push', default: true })
  tasksPush: boolean;

  @Column({ name: 'tasks_email', default: false })
  tasksEmail: boolean;

  @Column({ name: 'quiet_hours_enabled', default: false })
  quietHoursEnabled: boolean;

  @Column({ name: 'quiet_start', type: 'time', nullable: true })
  quietStart: string | null;

  @Column({ name: 'quiet_end', type: 'time', nullable: true })
  quietEnd: string | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => Organisation)
  @JoinColumn({ name: 'org_id' })
  organisation: Organisation;
}
