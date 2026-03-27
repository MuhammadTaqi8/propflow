import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsString, IsEnum, IsOptional, IsBoolean, IsNumber } from 'class-validator';
import { Property, PropertyType, Tenure, PropertyStatus } from './property.entity';
import { AuditService } from '../audit/audit.service';

export class CreatePropertyDto {
  @IsString() addressLine1: string;
  @IsOptional() @IsString() addressLine2?: string;
  @IsString() city: string;
  @IsOptional() @IsString() county?: string;
  @IsString() postcode: string;
  @IsEnum(['house','flat','hmo','commercial','land']) propertyType: PropertyType;
  @IsEnum(['freehold','leasehold','share_of_freehold','commonhold']) tenure: Tenure;
  @IsOptional() @IsEnum(['owner_occupied','let','vacant','under_renovation','sold']) status?: PropertyStatus;
  @IsOptional() @IsNumber() bedrooms?: number;
  @IsOptional() purchasePrice?: string;
  @IsOptional() purchaseDate?: string;
  @IsOptional() @IsBoolean() isHmo?: boolean;
  @IsOptional() @IsNumber() hmoMaxOccupants?: number;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePropertyDto extends CreatePropertyDto {}

@Injectable()
export class PropertiesService {
  constructor(
    @InjectRepository(Property) private repo: Repository<Property>,
    private readonly audit: AuditService,
  ) {}

  async findAll(orgId: string): Promise<Property[]> {
    return this.repo.find({ where: { orgId, deletedAt: null } });
  }

  async findOne(orgId: string, id: string): Promise<Property> {
    const p = await this.repo.findOne({ where: { id, orgId, deletedAt: null } });
    if (!p) throw new NotFoundException('Property not found');
    return p;
  }

  async create(orgId: string, dto: CreatePropertyDto, actorId: string): Promise<Property> {
    const p = this.repo.create({ ...dto, orgId });
    const saved = await this.repo.save(p);
    await this.audit.log({ action: 'property_created', orgId, userId: actorId, entityType: 'property', entityId: saved.id, newValues: dto as any });
    return saved;
  }

  async update(orgId: string, id: string, dto: UpdatePropertyDto, actorId: string): Promise<Property> {
    const p = await this.findOne(orgId, id);
    const old = { ...p };
    Object.assign(p, dto);
    const saved = await this.repo.save(p);
    await this.audit.log({ action: 'property_updated', orgId, userId: actorId, entityType: 'property', entityId: id, oldValues: old as any, newValues: dto as any });
    return saved;
  }

  async softDelete(orgId: string, id: string, actorId: string): Promise<void> {
    await this.findOne(orgId, id);
    await this.repo.update(id, { deletedAt: new Date() });
    await this.audit.log({ action: 'property_deleted', orgId, userId: actorId, entityType: 'property', entityId: id });
  }
}
