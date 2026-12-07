import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { toDateOnly } from '../common/dto/date-only';
import { Paginated, paginate } from '../common/dto/pagination.dto';
import { resolveChildCompanyId, workOrderScope } from '../common/security/access-scope';
import { AuthUser } from '../common/security/auth-user';
import { Prisma } from '../generated/prisma/client';
import { UserRole, WorkOrderStatus } from '../generated/prisma/enums';
import { CreateWorkOrderDto, UpdateWorkOrderDto, WorkOrderProgressDto, WorkOrderQueryDto } from './dto/work-order.dto';

const workOrderSelect = {
  id: true, companyId: true, propertyId: true, assignedTechnicianId: true, createdById: true,
  title: true, description: true, status: true, priority: true, scheduledDate: true,
  technicianNotes: true, completionNotes: true, completedAt: true, createdAt: true, updatedAt: true,
  company: { select: { id: true, name: true } },
  property: { select: { id: true, name: true, address: true, city: true, state: true, postalCode: true, customer: { select: { id: true, fullName: true, phone: true, email: true } } } },
  assignedTechnician: { select: { id: true, fullName: true, email: true } },
  createdBy: { select: { id: true, fullName: true } },
} satisfies Prisma.WorkOrderSelect;

/** Statuses a technician may move FROM to reach a given target status. */
const TECHNICIAN_TRANSITIONS: Partial<Record<WorkOrderStatus, WorkOrderStatus[]>> = {
  [WorkOrderStatus.IN_PROGRESS]: [WorkOrderStatus.NEW, WorkOrderStatus.SCHEDULED, WorkOrderStatus.IN_PROGRESS],
  [WorkOrderStatus.COMPLETED]: [WorkOrderStatus.IN_PROGRESS],
};

const toDate = (value: string | null | undefined) =>
  value === undefined ? undefined : value === null ? null : toDateOnly(value);

@Injectable()
export class WorkOrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, q: WorkOrderQueryDto): Promise<Paginated<unknown>> {
    const where: Prisma.WorkOrderWhereInput = {
      AND: [
        workOrderScope(user),
        q.companyId ? { companyId: q.companyId } : {},
        q.status ? { status: q.status } : {},
        q.priority ? { priority: q.priority } : {},
        q.propertyId ? { propertyId: q.propertyId } : {},
        q.assignedTechnicianId ? { assignedTechnicianId: q.assignedTechnicianId } : {},
        q.unassigned ? { assignedTechnicianId: null } : {},
        q.search
          ? { OR: [
              { title: { contains: q.search, mode: 'insensitive' } },
              { property: { name: { contains: q.search, mode: 'insensitive' } } },
              { property: { customer: { fullName: { contains: q.search, mode: 'insensitive' } } } },
            ] }
          : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.workOrder.findMany({
        where,
        select: workOrderSelect,
        orderBy: [{ scheduledDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }],
        ...paginate(q),
      }),
      this.prisma.workOrder.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  async findOne(user: AuthUser, id: string) {
    const workOrder = await this.prisma.workOrder.findFirst({ where: { AND: [{ id }, workOrderScope(user)] }, select: workOrderSelect });
    if (!workOrder) throw new NotFoundException('Work order not found');
    return workOrder;
  }

  async create(user: AuthUser, dto: CreateWorkOrderDto) {
    const { companyId: requested, scheduledDate, assignedTechnicianId, ...data } = dto;
    const companyId = await resolveChildCompanyId(user, requested, async () =>
      (await this.prisma.property.findUnique({ where: { id: dto.propertyId }, select: { companyId: true } }))?.companyId,
    );
    // The database enforces: property and technician belong to `companyId` (composite FKs),
    // and the technician is an ACTIVE user with role TECHNICIAN (trigger). Violations -> 400.
    return this.prisma.workOrder.create({
      data: {
        ...data,
        companyId,
        createdById: user.id,
        assignedTechnicianId: assignedTechnicianId ?? null,
        scheduledDate: toDate(scheduledDate) ?? null,
        status: scheduledDate ? WorkOrderStatus.SCHEDULED : WorkOrderStatus.NEW,
      },
      select: workOrderSelect,
    });
  }

  /** Admin edit (scheduling, assignment, details, status). Single scoped UPDATE statement. */
  async update(user: AuthUser, id: string, dto: UpdateWorkOrderDto) {
    const { scheduledDate, status, ...rest } = dto;
    const current = await this.prisma.workOrder.findFirst({
      where: { AND: [{ id }, workOrderScope(user)] },
      select: { status: true, scheduledDate: true, completionNotes: true },
    });
    if (!current) throw new NotFoundException('Work order not found');

    const parsedDate = toDate(scheduledDate);
    let nextStatus = status ?? current.status;
    if (status === undefined && scheduledDate && current.status === WorkOrderStatus.NEW) {
      nextStatus = WorkOrderStatus.SCHEDULED;
    }
    const nextDate = scheduledDate === undefined ? current.scheduledDate : parsedDate;
    if (nextStatus === WorkOrderStatus.SCHEDULED && !nextDate) {
      throw new BadRequestException('scheduledDate is required when status is SCHEDULED');
    }
    const completionNotes = dto.completionNotes === undefined ? current.completionNotes : dto.completionNotes;
    if (nextStatus === WorkOrderStatus.COMPLETED && !completionNotes) {
      throw new BadRequestException('completionNotes are required to complete a work order');
    }

    const data: Prisma.WorkOrderUncheckedUpdateManyInput = { ...rest, scheduledDate: parsedDate };
    if (nextStatus !== current.status) {
      data.status = nextStatus;
      data.completedAt = nextStatus === WorkOrderStatus.COMPLETED ? new Date() : null;
    }
    const { count } = await this.prisma.workOrder.updateMany({ where: { AND: [{ id }, workOrderScope(user)] }, data });
    if (count === 0) throw new NotFoundException('Work order not found');
    return this.findOne(user, id);
  }

  /**
   * Field update (status + notes). Technicians are limited to their own work orders by
   * workOrderScope and to forward transitions; the allowed "from" statuses are part of the
   * UPDATE's WHERE clause so a concurrent change cannot slip through.
   */
  async progress(user: AuthUser, id: string, dto: WorkOrderProgressDto) {
    const isTechnician = user.role === UserRole.TECHNICIAN;
    const data: Prisma.WorkOrderUncheckedUpdateManyInput = {};
    const conditions: Prisma.WorkOrderWhereInput[] = [{ id }, workOrderScope(user)];

    if (dto.technicianNotes !== undefined) data.technicianNotes = dto.technicianNotes;
    if (dto.completionNotes !== undefined) data.completionNotes = dto.completionNotes;

    if (dto.status !== undefined) {
      if (isTechnician) {
        const allowedFrom = TECHNICIAN_TRANSITIONS[dto.status];
        if (!allowedFrom) throw new ForbiddenException('Technicians can only start or complete work orders');
        conditions.push({ status: { in: allowedFrom } });
      }
      if (dto.status === WorkOrderStatus.COMPLETED && !dto.completionNotes) {
        throw new BadRequestException('completionNotes are required to complete a work order');
      }
      data.status = dto.status;
      data.completedAt = dto.status === WorkOrderStatus.COMPLETED ? new Date() : null;
    } else if (isTechnician) {
      // Notes-only update: technicians cannot edit work that is already completed.
      conditions.push({ status: { not: WorkOrderStatus.COMPLETED } });
    }

    if (Object.keys(data).length === 0) throw new BadRequestException('Nothing to update');

    const { count } = await this.prisma.workOrder.updateMany({ where: { AND: conditions }, data });
    if (count === 0) {
      // Distinguish "not visible to you" (404) from "visible but not allowed in its current state" (409).
      await this.findOne(user, id);
      throw new ConflictException('This status change is not allowed from the current status');
    }
    return this.findOne(user, id);
  }
}
