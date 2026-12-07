import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { companyScope, isAdmin, workOrderScope } from '../common/security/access-scope';
import { AuthUser } from '../common/security/auth-user';
import { Prisma } from '../generated/prisma/client';
import { WorkOrderPriority, WorkOrderStatus } from '../generated/prisma/enums';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every statistic is computed through the same authorisation scopes as the list endpoints. */
  async summary(user: AuthUser, companyId?: string) {
    const narrow = companyId ? { companyId } : {};
    const woWhere: Prisma.WorkOrderWhereInput = { AND: [workOrderScope(user), narrow] };
    const openWhere: Prisma.WorkOrderWhereInput = { AND: [woWhere, { status: { not: WorkOrderStatus.COMPLETED } }] };
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z');

    const [byStatus, byPriority, overdue, unassigned, upcoming, customers, properties] = await Promise.all([
      this.prisma.workOrder.groupBy({ by: ['status'], where: woWhere, _count: { _all: true } }),
      this.prisma.workOrder.groupBy({ by: ['priority'], where: openWhere, _count: { _all: true } }),
      this.prisma.workOrder.count({ where: { AND: [openWhere, { scheduledDate: { lt: today } }] } }),
      this.prisma.workOrder.count({ where: { AND: [openWhere, { assignedTechnicianId: null }] } }),
      this.prisma.workOrder.findMany({
        where: { AND: [openWhere, { scheduledDate: { gte: today } }] },
        orderBy: { scheduledDate: 'asc' },
        take: 5,
        select: {
          id: true, title: true, status: true, priority: true, scheduledDate: true,
          property: { select: { name: true } },
          assignedTechnician: { select: { fullName: true } },
          company: { select: { name: true } },
        },
      }),
      isAdmin(user) ? this.prisma.customer.count({ where: { AND: [companyScope(user), narrow] } }) : Promise.resolve(null),
      isAdmin(user) ? this.prisma.property.count({ where: { AND: [companyScope(user), narrow] } }) : Promise.resolve(null),
    ]);

    const statusCounts = Object.fromEntries(Object.values(WorkOrderStatus).map((s) => [s, 0])) as Record<WorkOrderStatus, number>;
    byStatus.forEach((row) => (statusCounts[row.status] = row._count._all));
    const openByPriority = Object.fromEntries(Object.values(WorkOrderPriority).map((p) => [p, 0])) as Record<WorkOrderPriority, number>;
    byPriority.forEach((row) => (openByPriority[row.priority] = row._count._all));

    return {
      totalWorkOrders: Object.values(statusCounts).reduce((a, b) => a + b, 0),
      statusCounts,
      openByPriority,
      overdue,
      unassigned,
      customers,
      properties,
      upcoming,
    };
  }
}
