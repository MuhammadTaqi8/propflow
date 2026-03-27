import {
  Controller, Get, Post, Delete, Param, Body, ParseUUIDPipe,
  HttpCode, HttpStatus, UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { IsString, IsNumber, IsOptional, IsUUID } from 'class-validator';
import { DocumentsService } from './documents.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentOrgId, CurrentUser } from '../../common/decorators/current-org.decorator';

class RequestUploadUrlDto {
  @IsString() fileName: string;
  @IsString() contentType: string;
  @IsNumber() fileSize: number;
  @IsString() documentType: string;
  @IsOptional() @IsUUID() propertyId?: string;
  @IsOptional() @IsUUID() obligationId?: string;
}

@ApiTags('documents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller({ path: 'documents', version: '1' })
export class DocumentsController {
  constructor(private readonly docs: DocumentsService) {}

  @Post('upload-url')
  @ApiOperation({ summary: 'Get a pre-signed S3 upload URL (5 min TTL)' })
  getUploadUrl(
    @CurrentOrgId() orgId: string,
    @CurrentUser() user: any,
    @Body() dto: RequestUploadUrlDto,
  ) {
    return this.docs.getUploadUrl(orgId, user.id, {
      fileName: dto.fileName,
      contentType: dto.contentType,
      fileSize: dto.fileSize,
      documentType: dto.documentType,
      propertyId: dto.propertyId,
      obligationId: dto.obligationId,
    });
  }

  @Get(':id/download-url')
  @ApiOperation({ summary: 'Get a pre-signed S3 download URL (15 min TTL)' })
  getDownloadUrl(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.docs.getDownloadUrl(orgId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a document record' })
  remove(@CurrentOrgId() orgId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.docs.softDelete(orgId, id);
  }
}
