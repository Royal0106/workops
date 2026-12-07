import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/security/auth-user';

// Compared against when the email is unknown, so response time does not reveal which emails exist.
const DUMMY_HASH = '$2b$12$y5hZHhJJi5S1pHbWyHOcbOKsnzuP9FJ5pHjRO9PRH0f1X/2lA5TdK';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async validateCredentials(email: string, password: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { company: { select: { isActive: true } } },
    });
    const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !passwordOk || !user.isActive || (user.company && !user.company.isActive)) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, companyId: user.companyId };
  }

  signToken(user: AuthUser): Promise<string> {
    // Only the user id goes in the token; role/company are re-read from the DB per request.
    return this.jwt.signAsync({ sub: user.id });
  }

  async profile(user: AuthUser) {
    const company = user.companyId
      ? await this.prisma.company.findUnique({ where: { id: user.companyId }, select: { id: true, name: true } })
      : null;
    return { ...user, company };
  }
}
