import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ScheduledEvent } from '../scheduler/scheduled-event.entity';
import { addDays, startOfMonth, endOfMonth } from 'date-fns';

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(ScheduledEvent) private events: Repository<ScheduledEvent>,
  ) {}

  async getHomeDashboard(orgId: string) {
    const today    = new Date();
    const in7days  = addDays(today, 7);
    const in30days = addDays(today, 30);
    const monthStart = startOfMonth(today);
    const monthEnd   = endOfMonth(today);

    const [overdue, thisWeek, thisMonth, monthlyTotal] = await Promise.all([
      // Overdue items
      this.events.createQueryBuilder('se')
        .innerJoinAndSelect('se.obligation', 'o')
        .innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId })
        .andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate < :today', { today })
        .orderBy('se.dueDate', 'ASC')
        .getMany(),

      // Due in next 7 days
      this.events.createQueryBuilder('se')
        .innerJoinAndSelect('se.obligation', 'o')
        .innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId })
        .andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate BETWEEN :today AND :in7days', { today, in7days })
        .orderBy('se.dueDate', 'ASC')
        .getMany(),

      // Due in next 30 days
      this.events.createQueryBuilder('se')
        .innerJoinAndSelect('se.obligation', 'o')
        .innerJoinAndSelect('o.property', 'p')
        .where('se.orgId = :orgId', { orgId })
        .andWhere('se.status = :s', { s: 'upcoming' })
        .andWhere('se.dueDate BETWEEN :today AND :in30days', { today, in30days })
        .orderBy('se.dueDate', 'ASC')
        .getMany(),

      // Monthly cost breakdown
      this.events.createQueryBuilder('se')
        .select('o.category', 'category')
        .addSelect('SUM(se.amount)', 'total')
        .addSelect('COUNT(*)', 'count')
        .innerJoin('se.obligation', 'o')
        .where('se.orgId = :orgId', { orgId })
        .andWhere('se.dueDate BETWEEN :monthStart AND :monthEnd', { monthStart, monthEnd })
        .groupBy('o.category')
        .getRawMany(),
    ]);

    return {
      overdue: overdue.map(this.summariseEvent),
      dueThisWeek: thisWeek.map(this.summariseEvent),
      dueThisMonth: thisMonth.map(this.summariseEvent),
      monthlyCosts: monthlyTotal,
    };
  }

  async getComplianceStatus(orgId: string, propertyId: string) {
    const categories = ['compliance_gas_safety', 'compliance_eicr', 'compliance_epc', 'licence_hmo', 'licence_selective'];
    const obligations = await this.events.manager
      .createQueryBuilder()
      .select('o.category', 'category')
      .addSelect('o.expiry_date', 'expiryDate')
      .addSelect('o.name', 'name')
      .from('obligations', 'o')
      .where('o.org_id = :orgId', { orgId })
      .andWhere('o.property_id = :propertyId', { propertyId })
      .andWhere('o.category = ANY(:cats)', { cats: categories })
      .andWhere('o.deleted_at IS NULL')
      .getRawMany();

    return obligations.map(o => {
      const daysUntil = o.expiryDate
        ? Math.floor((new Date(o.expiryDate).getTime() - Date.now()) / 86_400_000)
        : null;
      return {
        ...o,
        daysUntilExpiry: daysUntil,
        status: daysUntil === null ? 'unknown'
          : daysUntil < 0   ? 'expired'
          : daysUntil < 30  ? 'critical'
          : daysUntil < 90  ? 'warning'
          : 'ok',
      };
    });
  }

  private summariseEvent = (se: ScheduledEvent) => ({
    id:        se.id,
    dueDate:   se.dueDate,
    amount:    se.amount,
    status:    se.status,
    name:      se.obligation?.name,
    category:  se.obligation?.category,
    property:  {
      id:      se.obligation?.property?.id,
      address: se.obligation?.property?.addressLine1,
      postcode:se.obligation?.property?.postcode,
    },
  });
}