import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../generated/prisma/enums';

export const ROLES_KEY = 'roles';
/** Restricts a controller or route to the listed roles (checked by RolesGuard). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const ADMIN_ROLES = [UserRole.CORPORATE_ADMIN, UserRole.COMPANY_ADMIN] as const;
