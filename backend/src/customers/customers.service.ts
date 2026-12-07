import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Paginated, paginate, PaginationQueryDto } from '../common/dto/pagination.dto';
import { companyScope, resolveTargetCompanyId } from '../common/security/access-scope';
import { AuthUser } from '../common/security/auth-user';
import { Prisma } from '../generated/prisma/client';
import { CreateCustomerDto, UpdateCustomerDto } from './dto/customer.dto';

const customerSelect = {
  id: true, companyId: true, fullName: true, email: true, phone: true, address: true, createdAt: true, updatedAt: true,
  company: { select: { id: true, name: true } },
  _count: { select: { properties: true } },
} satisfies Prisma.CustomerSelect;

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: AuthUser, q: PaginationQueryDto): Promise<Paginated<unknown>> {
    const where: Prisma.CustomerWhereInput = {
      AND: [
        companyScope(user),
        q.companyId ? { companyId: q.companyId } : {},
        q.search
          ? { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { email: { contains: q.search, mode: 'insensitive' } }, { phone: { contains: q.search } }] }
          : {},
      ],
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({ where, select: customerSelect, orderBy: { fullName: 'asc' }, ...paginate(q) }),
      this.prisma.customer.count({ where }),
    ]);
    return { items, total, page: q.page, pageSize: q.pageSize };
  }

  async findOne(user: AuthUser, id: string) {
    const customer = await this.prisma.customer.findFirst({
      where: { AND: [{ id }, companyScope(user)] },
      select: {
        ...customerSelect,
        properties: { select: { id: true, name: true, address: true, city: true }, orderBy: { name: 'asc' } },
      },
    });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  create(user: AuthUser, dto: CreateCustomerDto) {
    const { companyId, ...data } = dto;
    return this.prisma.customer.create({
      data: { ...data, companyId: resolveTargetCompanyId(user, companyId) },
      select: customerSelect,
    });
  }

  /** Scoped, atomic update: the tenant filter is part of the UPDATE's WHERE clause. */
  async update(user: AuthUser, id: string, dto: UpdateCustomerDto) {
    const { count } = await this.prisma.customer.updateMany({ where: { AND: [{ id }, companyScope(user)] }, data: dto });
    if (count === 0) throw new NotFoundException('Customer not found');
    return this.findOne(user, id);
  }
}
