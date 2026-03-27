import {
  Controller, Get, Post, Patch, Delete,
  Param, Body, Query, ParseUUIDPipe, HttpCode, HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { ObligationsService }   from './obligations.service';
import { RecurrenceService }    from '../recurrence/recurrence.service';
import { CreateObligationDto }  from './dto/create-obligation.dto';
import { UpdateObligationDto }  from './dto/update-obligation.dto';
import { PreviewScheduleDto }   from './dto/preview-schedule.dto';
import { JwtAuthGuard }         from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

@ApiTags('obligations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'obligations', version: '1' })
export class ObligationsController {
  constructor(
    private readonly obligations: ObligationsService,
    private readonly recurrence: RecurrenceService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all obligations for the current organisation' })
  @ApiQuery({ name: 'propertyId', required: false })
  findAll(
    @CurrentOrgId() orgId: string,
    @Query('propertyId') propertyId?: string,
  ) {
    return this.obligations.findAll(orgId, propertyId);
  }

  @Get(':id')
  findOne(
    @CurrentOrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.obligations.findOne(orgId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Create an obligation (mortgage, bill, certificate, etc.)' })
  create(
    @CurrentOrgId() orgId: string,
    @CurrentUser()  user: any,
    @Body()         dto: CreateObligationDto,
  ) {
    return this.obligations.create(orgId, dto, user.id);
  }

  @Patch(':id')
  update(
    @CurrentOrgId()               orgId: string,
    @Param('id', ParseUUIDPipe)   id: string,
    @CurrentUser()                user: any,
    @Body()                       dto: UpdateObligationDto,
  ) {
    return this.obligations.update(orgId, id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentOrgId()               orgId: string,
    @Param('id', ParseUUIDPipe)   id: string,
    @CurrentUser()                user: any,
  ) {
    return this.obligations.softDelete(orgId, id, user.id);
  }

  @Post('preview-schedule')
  @ApiOperation({ summary: 'Preview next N due dates for a recurrence rule (no DB write)' })
  previewSchedule(@Body() dto: PreviewScheduleDto) {
    // Build a transient rule from the DTO and expand
    return this.recurrence.preview(dto as any, dto.count ?? 12);
  }
}