import { UserRole } from '../../generated/prisma/enums';

/** The authenticated principal attached to `request.user` by JwtStrategy. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  companyId: string | null;
}
