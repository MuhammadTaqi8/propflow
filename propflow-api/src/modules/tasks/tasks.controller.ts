import {
  Controller, Get, Post, Patch, Delete, Param, Body, Query,
  ParseUUIDPipe, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { TasksService, CreateTaskDto, UpdateTaskDto, CreateNoteDto } from './tasks.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'tasks', version: '1' })
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiQuery({ name: 'propertyId', required: false })
  findAll(@CurrentOrgId() orgId: string, @Query('propertyId') propertyId?: string) {
    return this.tasks.findAll(orgId, propertyId);
  }

  @Get(':id')
  findOne(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.findOne(orgId, id);
  }

  @Post()
  create(@CurrentOrgId() orgId: string, @CurrentUser() user: any, @Body() dto: CreateTaskDto) {
    return this.tasks.create(orgId, dto, user.id);
  }

  @Patch(':id')
  update(
    @CurrentOrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasks.update(orgId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.tasks.softDelete(orgId, id);
  }
}

@ApiTags('notes')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'notes', version: '1' })
export class NotesController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List notes filtered by property/obligation/task' })
  @ApiQuery({ name: 'propertyId', required: false })
  @ApiQuery({ name: 'obligationId', required: false })
  @ApiQuery({ name: 'taskId', required: false })
  getNotes(
    @CurrentOrgId() orgId: string,
    @Query('propertyId') propertyId?: string,
    @Query('obligationId') obligationId?: string,
    @Query('taskId') taskId?: string,
  ) {
    return this.tasks.getNotes(orgId, { propertyId, obligationId, taskId });
  }

  @Post()
  create(@CurrentOrgId() orgId: string, @CurrentUser() user: any, @Body() dto: CreateNoteDto) {
    return this.tasks.createNote(orgId, dto, user.id);
  }
}
