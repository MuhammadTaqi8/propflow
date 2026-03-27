import {
  Controller, Get, Post, Patch, Param, Body, Query,
  ParseUUIDPipe, HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsString, IsEnum, IsOptional, IsBoolean } from 'class-validator';
import { NotificationsService } from './notifications.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

class RegisterPushTokenDto {
  @IsString() token: string;
  @IsEnum(['ios', 'android', 'web']) platform: 'ios' | 'android' | 'web';
  @IsOptional() @IsString() deviceName?: string;
}

class UpdatePreferencesDto {
  @IsOptional() @IsBoolean() mortgagePush?: boolean;
  @IsOptional() @IsBoolean() mortgageEmail?: boolean;
  @IsOptional() @IsBoolean() compliancePush?: boolean;
  @IsOptional() @IsBoolean() complianceEmail?: boolean;
  @IsOptional() @IsBoolean() licencesPush?: boolean;
  @IsOptional() @IsBoolean() licencesEmail?: boolean;
  @IsOptional() @IsBoolean() quietHoursEnabled?: boolean;
  @IsOptional() @IsString() quietStart?: string;
  @IsOptional() @IsString() quietEnd?: string;
}

@ApiTags('notifications')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notifs: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List in-app notifications (cursor paginated)' })
  list(
    @CurrentUser() user: any,
    @CurrentOrgId() orgId: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.notifs.getInAppNotifications(user.id, orgId, cursor ? new Date(cursor) : undefined);
  }

  @Patch(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    return this.notifs.markRead(id, user.id);
  }

  @Post('push-tokens')
  @ApiOperation({ summary: 'Register a push device token' })
  registerToken(@CurrentUser() user: any, @Body() dto: RegisterPushTokenDto) {
    return this.notifs.registerPushToken(user.id, dto);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification preferences' })
  getPrefs(@CurrentUser() user: any, @CurrentOrgId() orgId: string) {
    return this.notifs.getPreferences(user.id, orgId);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update notification preferences' })
  updatePrefs(
    @CurrentUser() user: any,
    @CurrentOrgId() orgId: string,
    @Body() dto: UpdatePreferencesDto,
  ) {
    return this.notifs.updatePreferences(user.id, orgId, dto);
  }
}
