import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Document } from './document.entity';
import { randomUUID } from 'crypto';

@Injectable()
export class DocumentsService {
  private readonly s3: S3Client;
  private readonly bucket: string;

  constructor(
    @InjectRepository(Document) private docs: Repository<Document>,
    private readonly cfg: ConfigService,
  ) {
    this.bucket = cfg.getOrThrow('S3_BUCKET');
    this.s3 = new S3Client({ region: cfg.getOrThrow('AWS_REGION') });
  }

  /** Returns a pre-signed PUT URL for the client to upload directly to S3 */
  async getUploadUrl(
    orgId: string,
    userId: string,
    options: {
      fileName: string;
      contentType: string;
      fileSize: number;
      propertyId?: string;
      obligationId?: string;
      documentType: string;
    },
  ) {
    const key = `orgs/${orgId}/${options.propertyId ?? 'general'}/${randomUUID()}/${options.fileName}`;

    const cmd = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: options.contentType,
      ContentLength: options.fileSize,
      ServerSideEncryption: 'AES256',
      Tagging: `orgId=${orgId}`,
    });

    const uploadUrl = await getSignedUrl(this.s3, cmd, { expiresIn: 300 });

    // Create document record (before upload completes — confirmed on webhook or polling)
    const doc = this.docs.create({
      orgId,
      uploadedBy: userId,
      propertyId: options.propertyId,
      obligationId: options.obligationId,
      documentType: options.documentType,
      fileName: options.fileName,
      s3Key: key,
      contentType: options.contentType,
      fileSizeBytes: options.fileSize,
    });
    const saved = await this.docs.save(doc);

    return { documentId: saved.id, uploadUrl, key };
  }

  /** Returns a pre-signed GET URL (15 min TTL) */
  async getDownloadUrl(orgId: string, documentId: string): Promise<string> {
    const doc = await this.docs.findOne({ where: { id: documentId, orgId, deletedAt: null } });
    if (!doc) throw new NotFoundException('Document not found');

    const cmd = new GetObjectCommand({ Bucket: this.bucket, Key: doc.s3Key });
    return getSignedUrl(this.s3, cmd, { expiresIn: 900 });
  }

  async softDelete(orgId: string, documentId: string): Promise<void> {
    await this.docs.update({ id: documentId, orgId }, { deletedAt: new Date() });
    // S3 object remains – deleted after retention period via lifecycle policy
  }
}
