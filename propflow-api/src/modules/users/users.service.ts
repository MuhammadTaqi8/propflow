import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsOptional, IsString, IsBoolean } from 'class-validator';
import { User } from './user.entity';
import { OrgMembership } from './org-membership.entity';

export class UpdateProfileDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsBoolean() marketingEmailConsent?: boolean;
  @IsOptional() @IsBoolean() marketingPushConsent?: boolean;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(OrgMembership) private memberships: Repository<OrgMembership>,
  ) {}

  async findById(id: string): Promise<User> {
    const u = await this.users.findOne({ where: { id, deletedAt: null } });
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<User> {
    const u = await this.findById(id);
    Object.assign(u, dto);
    return this.users.save(u);
  }

  async getOrganisations(userId: string) {
    return this.memberships.find({
      where: { userId },
      relations: ['organisation'],
    });
  }
}
