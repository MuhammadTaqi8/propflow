import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Task } from './task.entity';
import { Note } from './note.entity';
import { TasksService } from './tasks.service';
import { TasksController, NotesController } from './tasks.controller';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TypeOrmModule.forFeature([Task, Note]), AuditModule],
  providers: [TasksService],
  controllers: [TasksController, NotesController],
  exports: [TasksService],
})
export class TasksModule {}
