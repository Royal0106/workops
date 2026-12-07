import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Request } from 'express';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/security/auth-user';
import { AUTH_COOKIE } from './auth.constants';

interface JwtPayload {
  sub: string;
}

/**
 * Reads the JWT from the HTTP-only cookie (never from localStorage / JS).
 * The user is re-loaded from the database on each request so that role changes,
 * company moves and deactivation take effect immediately rather than at token expiry.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([(req: Request) => req?.cookies?.[AUTH_COOKIE] ?? null]),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, fullName: true, role: true, companyId: true, isActive: true, company: { select: { isActive: true } } },
    });
    if (!user || !user.isActive || (user.company && !user.company.isActive)) {
      throw new UnauthorizedException();
    }
    return { id: user.id, email: user.email, fullName: user.fullName, role: user.role, companyId: user.companyId };
  }
}
