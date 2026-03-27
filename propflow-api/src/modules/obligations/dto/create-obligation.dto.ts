import { IsString, IsEnum, IsOptional, IsNumber, IsUUID, IsBoolean } from 'class-validator';
import { ObligationCategory } from '../obligation.entity';

export class CreateObligationDto {
  @IsUUID() propertyId: string;

  @IsEnum([
    'mortgage', 'council_tax',
    'utility_gas', 'utility_electricity', 'utility_water', 'utility_broadband', 'utility_other',
    'ground_rent', 'service_charge',
    'insurance_landlord', 'insurance_buildings', 'insurance_contents', 'insurance_rent_guarantee',
    'compliance_gas_safety', 'compliance_eicr', 'compliance_epc',
    'licence_hmo', 'licence_selective', 'licence_additional',
    'maintenance_contract', 'other',
  ])
  category: ObligationCategory;

  @IsString() name: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() recurrenceRuleId?: string;
  @IsOptional() @IsNumber() amount?: number;
  @IsOptional() @IsString() currency?: string;
  @IsOptional() nextDueDate?: string;
  @IsOptional() expiryDate?: string;
  @IsOptional() @IsNumber() renewalNoticeDays?: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() referenceNumber?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
