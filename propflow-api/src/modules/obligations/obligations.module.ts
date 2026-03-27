import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Obligation } from './obligation.entity';
import { Mortgage } from './mortgage.entity';
import { CouncilTaxAccount } from './council-tax-account.entity';
import { ComplianceCertificate } from './compliance-certificate.entity';
import { PropertyLicence } from './property-licence.entity';
import { ObligationsService } from './obligations.service';
import { ObligationsController } from './obligations.controller';
import { RecurrenceModule } from '../recurrence/recurrence.module';
import { SchedulerModule } from '../scheduler/scheduler.module';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Obligation, Mortgage, CouncilTaxAccount, ComplianceCertificate, PropertyLicence]),
    RecurrenceModule,
    SchedulerModule,
    AuditModule,
  ],
  providers: [ObligationsService],
  controllers: [ObligationsController],
  exports: [ObligationsService],
})
export class ObligationsModule {}
