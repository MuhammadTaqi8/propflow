import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { IsString, IsOptional, IsEnum, IsUUID } from 'class-validator';
import { Task, TaskStatus } from './task.entity';
import { Note } from './note.entity';

export class CreateTaskDto {
  @IsString() title: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() propertyId?: string;
  @IsOptional() @IsUUID() obligationId?: string;
  @IsOptional() @IsUUID() assignedTo?: string;
  @IsOptional() dueDate?: string;
}

export class UpdateTaskDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(['todo', 'in_progress', 'done', 'cancelled']) status?: TaskStatus;
  @IsOptional() @IsUUID() assignedTo?: string;
  @IsOptional() dueDate?: string;
}

export class CreateNoteDto {
  @IsString() content: string;
  @IsOptional() @IsUUID() propertyId?: string;
  @IsOptional() @IsUUID() obligationId?: string;
  @IsOptional() @IsUUID() taskId?: string;
}

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task) private tasks: Repository<Task>,
    @InjectRepository(Note) private notes: Repository<Note>,
  ) {}

  async findAll(orgId: string, propertyId?: string): Promise<Task[]> {
    const q = this.tasks.createQueryBuilder('t')
      .where('t.orgId = :orgId', { orgId })
      .andWhere('t.deletedAt IS NULL')
      .leftJoinAndSelect('t.assignee', 'a')
      .orderBy('t.dueDate', 'ASC', 'NULLS LAST');
    if (propertyId) q.andWhere('t.propertyId = :propertyId', { propertyId });
    return q.getMany();
  }

  async findOne(orgId: string, id: string): Promise<Task> {
    const t = await this.tasks.findOne({ where: { id, orgId, deletedAt: null }, relations: ['assignee', 'creator'] });
    if (!t) throw new NotFoundException('Task not found');
    return t;
  }

  async create(orgId: string, dto: CreateTaskDto, actorId: string): Promise<Task> {
    return this.tasks.save(this.tasks.create({ ...dto, orgId, createdBy: actorId }));
  }

  async update(orgId: string, id: string, dto: UpdateTaskDto): Promise<Task> {
    const t = await this.findOne(orgId, id);
    if (dto.status === 'done' && t.status !== 'done') {
      (dto as any).completedAt = new Date();
    }
    Object.assign(t, dto);
    return this.tasks.save(t);
  }

  async softDelete(orgId: string, id: string): Promise<void> {
    await this.findOne(orgId, id);
    await this.tasks.update(id, { deletedAt: new Date() });
  }

  async createNote(orgId: string, dto: CreateNoteDto, actorId: string): Promise<Note> {
    return this.notes.save(this.notes.create({ ...dto, orgId, authorId: actorId }));
  }

  async getNotes(orgId: string, filters: { propertyId?: string; obligationId?: string; taskId?: string }): Promise<Note[]> {
    const q = this.notes.createQueryBuilder('n')
      .where('n.orgId = :orgId', { orgId })
      .andWhere('n.deletedAt IS NULL')
      .leftJoinAndSelect('n.author', 'a')
      .orderBy('n.createdAt', 'DESC');
    if (filters.propertyId)   q.andWhere('n.propertyId = :pid', { pid: filters.propertyId });
    if (filters.obligationId) q.andWhere('n.obligationId = :oid', { oid: filters.obligationId });
    if (filters.taskId)       q.andWhere('n.taskId = :tid', { tid: filters.taskId });
    return q.getMany();
  }
}
