import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule }          from './modules/auth/auth.module';
import { UsersModule }         from './modules/users/users.module';
import { OrganisationsModule } from './modules/organisations/organisations.module';
import { PropertiesModule }    from './modules/properties/properties.module';
import { ObligationsModule }   from './modules/obligations/obligations.module';
import { RecurrenceModule }    from './modules/recurrence/recurrence.module';
import { SchedulerModule }     from './modules/scheduler/scheduler.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { DocumentsModule }     from './modules/documents/documents.module';
import { TasksModule }         from './modules/tasks/tasks.module';
import { DashboardModule }     from './modules/dashboard/dashboard.module';
import { AuditModule }         from './modules/audit/audit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        type: 'postgres',
        url: cfg.getOrThrow('DATABASE_URL'),
        ssl: cfg.get('NODE_ENV') === 'production' ? { rejectUnauthorized: true } : false,
        autoLoadEntities: true,
        synchronize: false,          // always use migrations in prod
        logging: cfg.get('NODE_ENV') !== 'production',
        extra: { max: 20 },          // connection pool size
      }),
    }),

    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => ({
        connection: { url: cfg.getOrThrow('REDIS_URL') },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: 100,
          removeOnFail: 500,
        },
      }),
    }),

    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    ScheduleModule.forRoot(),

    AuthModule,
    UsersModule,
    OrganisationsModule,
    PropertiesModule,
    ObligationsModule,
    RecurrenceModule,
    SchedulerModule,
    NotificationsModule,
    DocumentsModule,
    TasksModule,
    DashboardModule,
    AuditModule,
  ],
})
export class AppModule {}
