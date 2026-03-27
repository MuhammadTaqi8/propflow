import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsString, IsOptional, IsEmail } from 'class-validator';
import { Organisation } from './organisation.entity';
import { OrgMembership, UserRole } from '../users/org-membership.entity';
import { AuditService } from '../audit/audit.service';

export class CreateOrganisationDto {
  @IsString() name: string;
  @IsString() slug: string;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsEmail() billingEmail?: string;
}

export class UpdateOrganisationDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsEmail() billingEmail?: string;
}

export class InviteMemberDto {
  @IsString() userId: string;
  @IsString() role: UserRole;
}

@Injectable()
export class OrganisationsService {
  constructor(
    @InjectRepository(Organisation) private orgs: Repository<Organisation>,
    @InjectRepository(OrgMembership) private memberships: Repository<OrgMembership>,
    private readonly audit: AuditService,
  ) {}

  async create(dto: CreateOrganisationDto, ownerId: string): Promise<Organisation> {
    const org = await this.orgs.save(this.orgs.create(dto));
    await this.memberships.save(
      this.memberships.create({ orgId: org.id, userId: ownerId, role: 'owner', acceptedAt: new Date() }),
    );
    return org;
  }

  async findOne(id: string): Promise<Organisation> {
    const org = await this.orgs.findOne({ where: { id, deletedAt: null } });
    if (!org) throw new NotFoundException('Organisation not found');
    return org;
  }

  async update(id: string, dto: UpdateOrganisationDto): Promise<Organisation> {
    const org = await this.findOne(id);
    Object.assign(org, dto);
    return this.orgs.save(org);
  }

  async getMembers(orgId: string) {
    return this.memberships.find({
      where: { orgId },
      relations: ['user'],
    });
  }

  async addMember(orgId: string, dto: InviteMemberDto, actorId: string) {
    const existing = await this.memberships.findOne({ where: { orgId, userId: dto.userId } });
    if (existing) return existing;
    const m = await this.memberships.save(
      this.memberships.create({ orgId, userId: dto.userId, role: dto.role, invitedBy: actorId }),
    );
    await this.audit.log({ action: 'org_member_added', orgId, userId: actorId, entityType: 'org_membership', entityId: m.id });
    return m;
  }

  async removeMember(orgId: string, userId: string, actorId: string): Promise<void> {
    const m = await this.memberships.findOne({ where: { orgId, userId } });
    if (!m) throw new NotFoundException('Member not found');
    if (m.role === 'owner') throw new ForbiddenException('Cannot remove organisation owner');
    await this.memberships.remove(m);
    await this.audit.log({ action: 'org_member_removed', orgId, userId: actorId });
  }
}
