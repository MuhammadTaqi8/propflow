import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { DashboardService } from './dashboard.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId } from '../../common/decorators/current-org.decorator';

@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'dashboard', version: '1' })
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @ApiOperation({ summary: 'Home dashboard: overdue, this week, this month, monthly costs' })
  getHome(@CurrentOrgId() orgId: string) {
    return this.dashboard.getHomeDashboard(orgId);
  }

  @Get('compliance/:propertyId')
  @ApiOperation({ summary: 'Compliance status for a specific property' })
  getCompliance(
    @CurrentOrgId() orgId: string,
    @Param('propertyId', ParseUUIDPipe) propertyId: string,
  ) {
    return this.dashboard.getComplianceStatus(orgId, propertyId);
  }
}
