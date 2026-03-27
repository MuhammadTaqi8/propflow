import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Repository } from 'typeorm';
import { Queue } from 'bullmq';
import { NotificationLog } from './notification-log.entity';
import { NotificationPreference } from './notification-preference.entity';
import { PushToken } from './push-token.entity';
import { NOTIFICATION_QUEUE } from '../scheduler/scheduler.service';

interface DispatchPayload {
  orgId: string;
  obligationId?: string;
  eventId?: string;
  channels: string[];
  title: string;
  body: string;
  idempotencyKey: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(NotificationLog)
    private logs: Repository<NotificationLog>,
    @InjectRepository(NotificationPreference)
    private prefs: Repository<NotificationPreference>,
    @InjectRepository(PushToken) private pushTokens: Repository<PushToken>,
    @InjectQueue(NOTIFICATION_QUEUE) private queue: Queue,
  ) {}

  async dispatch(payload: DispatchPayload) {
    // Find all users in the org who have active tokens / email prefs
    const tokens = await this.pushTokens.find({
      where: { active: true },
      relations: ['user'],
    });

    for (const token of tokens) {
      if (!payload.channels.includes('push')) continue;

      const logKey = `${payload.idempotencyKey}:push:${token.userId}`;
      const exists = await this.logs.findOne({
        where: { idempotencyKey: logKey },
      });
      if (exists) continue;

      const log = this.logs.create({
        orgId: payload.orgId,
        userId: token.userId,
        scheduledEventId: payload.eventId,
        obligationId: payload.obligationId,
        channel: 'push',
        status: 'pending',
        subject: payload.title,
        bodyPreview: payload.body,
        idempotencyKey: logKey,
      });
      await this.logs.save(log);

      await this.queue.add(
        'send-push',
        {
          logId: log.id,
          platform: token.platform,
          token: token.token,
          title: payload.title,
          body: payload.body,
        },
        { jobId: `push:${log.id}` },
      );
    }

    if (payload.channels.includes('in_app')) {
      // In-app: just the log record, the mobile app polls /notifications
      const logKey = `${payload.idempotencyKey}:in_app`;
      const exists = await this.logs.findOne({
        where: { idempotencyKey: logKey },
      });
      if (!exists) {
        const log = this.logs.create({
          orgId: payload.orgId,
          obligationId: payload.obligationId,
          scheduledEventId: payload.eventId,
          channel: 'in_app',
          status: 'sent', // available for polling immediately
          subject: payload.title,
          bodyPreview: payload.body,
          sentAt: new Date(),
          idempotencyKey: logKey,
        });
        await this.logs.save(log);
      }
    }
  }

  async markRead(logId: string, userId: string) {
    await this.logs.update(
      { id: logId, userId },
      { status: 'read', readAt: new Date() },
    );
  }

  async getInAppNotifications(userId: string, orgId: string, cursor?: Date) {
    const q = this.logs
      .createQueryBuilder('nl')
      .where('nl.userId = :userId', { userId })
      .andWhere('nl.orgId = :orgId', { orgId })
      .andWhere('nl.channel = :ch', { ch: 'in_app' })
      .orderBy('nl.createdAt', 'DESC')
      .take(50);
    if (cursor) q.andWhere('nl.createdAt < :cursor', { cursor });
    return q.getMany();
  }

  async registerPushToken(userId: string, dto: { token: string; platform: string; deviceName?: string }) {
    const existing = await this.pushTokens.findOne({ where: { token: dto.token } });
    if (existing) {
      await this.pushTokens.update(existing.id, { active: true, userId });
      return existing;
    }
    return this.pushTokens.save(
      this.pushTokens.create({ userId, token: dto.token, platform: dto.platform as any, deviceName: dto.deviceName }),
    );
  }

  async getPreferences(userId: string, orgId: string) {
    return this.prefs.findOne({ where: { userId, orgId } });
  }

  async updatePreferences(userId: string, orgId: string, dto: Partial<Record<string, unknown>>) {
    let pref = await this.prefs.findOne({ where: { userId, orgId } });
    if (!pref) {
      pref = this.prefs.create({ userId, orgId });
    }
    Object.assign(pref, dto);
    return this.prefs.save(pref);
  }
}
