import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/user.entity';
import { OrgMembership } from '../users/org-membership.entity';

export interface JwtPayload {
  sub: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    cfg: ConfigService,
    @InjectRepository(User) private users: Repository<User>,
    @InjectRepository(OrgMembership) private memberships: Repository<OrgMembership>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: cfg.getOrThrow('JWT_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload) {
    const user = await this.users.findOne({ where: { id: payload.sub, deletedAt: null } });
    if (!user) throw new UnauthorizedException();

    // Attach orgId from header X-Org-Id, validated against membership
    const orgId = (req.headers as Record<string, string>)['x-org-id'];
    if (orgId) {
      const member = await this.memberships.findOne({ where: { userId: user.id, orgId } });
      if (!member) throw new UnauthorizedException('Not a member of this organisation');
      (req as any).orgId = orgId;
      (req as any).orgRole = member.role;
    }

    return user;
  }
}
