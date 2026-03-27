import {
  Controller, Get, Post, Patch, Delete, Param, Body,
  ParseUUIDPipe, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import {
  OrganisationsService,
  CreateOrganisationDto,
  UpdateOrganisationDto,
  InviteMemberDto,
} from './organisations.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

@ApiTags('organisations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'organisations', version: '1' })
export class OrganisationsController {
  constructor(private readonly orgs: OrganisationsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new organisation' })
  create(@CurrentUser() user: any, @Body() dto: CreateOrganisationDto) {
    return this.orgs.create(dto, user.id);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgs.findOne(id);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrganisationDto) {
    return this.orgs.update(id, dto);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'List organisation members' })
  getMembers(@Param('id', ParseUUIDPipe) id: string) {
    return this.orgs.getMembers(id);
  }

  @Post(':id/members')
  @ApiOperation({ summary: 'Invite a member to the organisation' })
  addMember(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
    @Body() dto: InviteMemberDto,
  ) {
    return this.orgs.addMember(id, dto, user.id);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() user: any,
  ) {
    return this.orgs.removeMember(id, userId, user.id);
  }
}
