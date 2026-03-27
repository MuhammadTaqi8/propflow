import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';

@Module({
  imports: [TypeOrmModule.forFeature([ScheduledEvent])],
  providers: [DashboardService],
  controllers: [DashboardController],
})
export class DashboardModule {}
