import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { User }          from '../users/user.entity';
import { RefreshToken }  from './refresh-token.entity';
import { AuditService }  from '../audit/audit.service';

const BCRYPT_ROUNDS = 12;
const REFRESH_TTL_DAYS = 30;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)         private users: Repository<User>,
    @InjectRepository(RefreshToken) private tokens: Repository<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly audit: AuditService,
    private readonly dataSource: DataSource,
  ) {}

  async register(email: string, password: string, fullName: string) {
    const existing = await this.users.findOne({ where: { email: email.toLowerCase() } });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const user = this.users.create({ email: email.toLowerCase(), passwordHash, fullName });
    await this.users.save(user);

    await this.audit.log({ action: 'login', userId: user.id });
    return this.issueTokenPair(user);
  }

  async login(email: string, password: string, deviceInfo?: object) {
    const user = await this.users.findOne({ where: { email: email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash ?? ''))) {
      // Increment failed count but don't reveal which field was wrong
      if (user) {
        await this.users.increment({ id: user.id }, 'failedLoginCount', 1);
        if (user.failedLoginCount >= 9) {
          await this.users.update(user.id, {
            lockedUntil: new Date(Date.now() + 15 * 60 * 1000),
          });
        }
      }
      throw new UnauthorizedException('Invalid credentials');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account temporarily locked – try again later');
    }

    await this.users.update(user.id, { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() });
    await this.audit.log({ action: 'login', userId: user.id });
    return this.issueTokenPair(user, deviceInfo);
  }

  async refresh(rawRefreshToken: string) {
    const hash = createHash('sha256').update(rawRefreshToken).digest('hex');
    const stored = await this.tokens.findOne({
      where: { tokenHash: hash },
      relations: ['user'],
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Rotate: revoke old, issue new
    await this.tokens.update(stored.id, { revokedAt: new Date() });
    return this.issueTokenPair(stored.user);
  }

  async logout(rawRefreshToken: string) {
    const hash = createHash('sha256').update(rawRefreshToken).digest('hex');
    await this.tokens.update({ tokenHash: hash }, { revokedAt: new Date() });
  }

  private async issueTokenPair(user: User, deviceInfo?: object) {
    const payload = { sub: user.id, email: user.email };
    const accessToken = this.jwt.sign(payload, { expiresIn: '15m' });

    const raw = randomBytes(48).toString('base64url');
    const tokenHash = createHash('sha256').update(raw).digest('hex');
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 86_400_000);

    await this.tokens.save(this.tokens.create({ user, tokenHash, expiresAt, deviceInfo }));

    return { accessToken, refreshToken: raw, expiresIn: 900 };
  }
}
