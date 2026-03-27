import {
  Controller, Get, Post, Patch, Delete, Param, Body,
  ParseUUIDPipe, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { PropertiesService, CreatePropertyDto, UpdatePropertyDto } from './properties.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

@ApiTags('properties')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'properties', version: '1' })
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  @Get()
  @ApiOperation({ summary: 'List all properties for the organisation' })
  findAll(@CurrentOrgId() orgId: string) {
    return this.properties.findAll(orgId);
  }

  @Get(':id')
  findOne(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.properties.findOne(orgId, id);
  }

  @Post()
  create(@CurrentOrgId() orgId: string, @CurrentUser() user: any, @Body() dto: CreatePropertyDto) {
    return this.properties.create(orgId, dto, user.id);
  }

  @Patch(':id')
  update(
    @CurrentOrgId() orgId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
    @Body() dto: UpdatePropertyDto,
  ) {
    return this.properties.update(orgId, id, dto, user.id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    return this.properties.softDelete(orgId, id, user.id);
  }
}
