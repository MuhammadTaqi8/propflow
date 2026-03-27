import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Obligation }        from './obligation.entity';
import { CreateObligationDto } from './dto/create-obligation.dto';
import { UpdateObligationDto } from './dto/update-obligation.dto';
import { SchedulerService }  from '../scheduler/scheduler.service';
import { AuditService }      from '../audit/audit.service';

@Injectable()
export class ObligationsService {
  constructor(
    @InjectRepository(Obligation) private obligations: Repository<Obligation>,
    private readonly scheduler: SchedulerService,
    private readonly audit: AuditService,
  ) {}

  async create(orgId: string, dto: CreateObligationDto, actorId: string): Promise<Obligation> {
    const obl = this.obligations.create({ ...dto, orgId });
    const saved = await this.obligations.save(obl);

    // Immediately trigger event materialisation in background
    await this.scheduler.triggerMaterialise(saved.id);

    await this.audit.log({
      action: 'obligation_created',
      orgId,
      userId: actorId,
      entityType: 'obligation',
      entityId: saved.id,
      newValues: dto,
    });

    return saved;
  }

  async findAll(orgId: string, propertyId?: string): Promise<Obligation[]> {
    const query = this.obligations.createQueryBuilder('o')
      .where('o.orgId = :orgId', { orgId })
      .andWhere('o.deletedAt IS NULL')
      .leftJoinAndSelect('o.property', 'p')
      .orderBy('o.nextDueDate', 'ASC');

    if (propertyId) query.andWhere('o.propertyId = :propertyId', { propertyId });
    return query.getMany();
  }

  async findOne(orgId: string, id: string): Promise<Obligation> {
    const obl = await this.obligations.findOne({
      where: { id, orgId, deletedAt: null },
      relations: ['property', 'recurrenceRule', 'recurrenceRule.reminderOffsets'],
    });
    if (!obl) throw new NotFoundException('Obligation not found');
    return obl;
  }

  async update(orgId: string, id: string, dto: UpdateObligationDto, actorId: string): Promise<Obligation> {
    const obl = await this.findOne(orgId, id);
    const old = { ...obl };
    Object.assign(obl, dto);
    const saved = await this.obligations.save(obl);

    await this.scheduler.triggerMaterialise(saved.id);
    await this.audit.log({
      action: 'obligation_updated',
      orgId,
      userId: actorId,
      entityType: 'obligation',
      entityId: id,
      oldValues: old,
      newValues: dto,
    });

    return saved;
  }

  async softDelete(orgId: string, id: string, actorId: string): Promise<void> {
    const obl = await this.findOne(orgId, id);
    await this.obligations.update(id, { deletedAt: new Date(), isActive: false });
    await this.audit.log({
      action: 'obligation_deleted',
      orgId,
      userId: actorId,
      entityType: 'obligation',
      entityId: id,
    });
  }
}
