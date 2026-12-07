import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Paginated, paginate } from '../common/dto/pagination.dto';
import { companyScope, resolveChildCompanyId } from '../common/security/access-scope';
import { AuthUser } from '../common/security/auth-user';
import { Prisma } from '../generated/prisma/client';
import { CreatePropertyDto, PropertyQueryDto, UpdatePropertyDto } from './dto/property.dto';

const propertySelect = {
  id: true, companyId: true, customerId: true, name: true, address: true, city: true, state: true,
  postalCode: true, description: true, createdAt: true, updatedAt: true,
  company: { select: { id: true, name: true } },
  customer: { select: { id: true, fullName: true } },
  _count: { select: { workOrders: true } },
} satisfies Prisma.PropertySelect;

@Injectable()
export class PropertiesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, q: PropertyQueryDto): Promise<Paginated<unknown>> {
    const where: Prisma.PropertyWhereInput = {
      AND: [
        companyScope(user),
        q.companyId ? { companyId: q.companyId } : {},
        q.customerId ? { customerId: q.customerId } : {},
        q.search
          ? { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { address: { contains: q.search, mode: 'insensitive' } }, { city: { contains: q.search, mode: 'insensitive' } }] }
          : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.property.findMany({ where, select: propertySelect, orderBy: { name: 'asc' }, ...paginate(q) }),
      this.prisma.property.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  async findOne(user: AuthUser, id: string) {
    const property = await this.prisma.property.findFirst({ where: { AND: [{ id }, companyScope(user)] }, select: propertySelect });
    if (!property) throw new NotFoundException('Property not found');
    return property;
  }

  async create(user: AuthUser, dto: CreatePropertyDto) {
    const { companyId: requested, ...data } = dto;
    const companyId = await resolveChildCompanyId(user, requested, async () =>
      (await this.prisma.customer.findUnique({ where: { id: dto.customerId }, select: { companyId: true } }))?.companyId,
    );
    // If customerId belongs to another company, properties_company_customer_fkey rejects the INSERT.
    return this.prisma.property.create({ data: { ...data, companyId }, select: propertySelect });
  }

  async update(user: AuthUser, id: string, dto: UpdatePropertyDto) {
    // Scoped + atomic. A customerId from another company is rejected by the composite FK.
    const { count } = await this.prisma.property.updateMany({ where: { AND: [{ id }, companyScope(user)] }, data: dto });
    if (count === 0) throw new NotFoundException('Property not found');
    return this.findOne(user, id);
  }
}
