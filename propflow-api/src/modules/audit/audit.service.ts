import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './audit-log.entity';

interface LogPayload {
  action: string;
  orgId?: string;
  userId?: string;
  entityType?: string;
  entityId?: string;
  oldValues?: object;
  newValues?: object;
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuditService {
  constructor(@InjectRepository(AuditLog) private repo: Repository<AuditLog>) {}

  async log(payload: LogPayload): Promise<void> {
    const entry = this.repo.create(payload as Partial<AuditLog>);
    await this.repo.save(entry);
  }
}