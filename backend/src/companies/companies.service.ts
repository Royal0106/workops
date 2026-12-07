import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/security/auth-user';
import { UserRole } from '../generated/prisma/enums';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Corporate admins see every company; everyone else only their own. */
  list(user: AuthUser) {
    return this.prisma.company.findMany({
      where: user.role === UserRole.CORPORATE_ADMIN ? {} : { id: user.companyId ?? '00000000-0000-0000-0000-000000000000' },
      select: { id: true, name: true, description: true, isActive: true },
      orderBy: { name: 'asc' },
    });
  }
}
