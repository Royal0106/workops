import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { companyScope } from '../common/security/access-scope';
import { AuthUser } from '../common/security/auth-user';
import { UserRole } from '../generated/prisma/enums';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active technicians the caller may assign work to (used by the assignment dropdown). */
  technicians(user: AuthUser, companyId?: string) {
    return this.prisma.user.findMany({
      where: {
        AND: [companyScope(user), companyId ? { companyId } : {}, { role: UserRole.TECHNICIAN, isActive: true }],
      },
      select: { id: true, fullName: true, email: true, companyId: true },
      orderBy: { fullName: 'asc' },
    });
  }
}
