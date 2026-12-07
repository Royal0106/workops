import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { UserRole } from '../../generated/prisma/enums';
import { AuthUser } from './auth-user';

/**
 * CENTRALISED AUTHORISATION SCOPES
 * --------------------------------
 * Every service builds its Prisma `where` clause by combining:
 *
 *     { AND: [ <scope from this file>, <request filters> ] }
 *
 * Using `AND` (never object spread) guarantees that a request filter such as
 * `?companyId=<other company>` can only NARROW the scope, never replace it.
 * Records outside the scope are reported as 404 so their existence is not leaked.
 *
 *  - CORPORATE_ADMIN: all companies
 *  - COMPANY_ADMIN:   companyId = own company
 *  - TECHNICIAN:      companyId = own company AND assignedTechnicianId = own id (work orders only)
 */

/** Tenant filter usable on any model that has a `companyId` column. */
export function companyScope(user: AuthUser): { companyId?: string } {
  if (user.role === UserRole.CORPORATE_ADMIN) return {};
  if (!user.companyId) {
    // Defensive: the DB CHECK constraint makes this impossible for non-corporate users.
    throw new ForbiddenException('User is not attached to a company');
  }
  return { companyId: user.companyId };
}

export function workOrderScope(user: AuthUser): Prisma.WorkOrderWhereInput {
  if (user.role === UserRole.TECHNICIAN) {
    return { ...companyScope(user), assignedTechnicianId: user.id };
  }
  return companyScope(user);
}

/**
 * Decides which company a NEW record belongs to.
 *  - Company admins always create inside their own company; a different requested company is rejected.
 *  - Corporate admins must say which company the record belongs to.
 */
export function resolveTargetCompanyId(user: AuthUser, requestedCompanyId?: string): string {
  if (user.role === UserRole.CORPORATE_ADMIN) {
    if (!requestedCompanyId) {
      throw new ForbiddenException('companyId is required for corporate administrators');
    }
    return requestedCompanyId;
  }
  if (!user.companyId) throw new ForbiddenException('User is not attached to a company');
  if (requestedCompanyId && requestedCompanyId !== user.companyId) {
    throw new ForbiddenException('You cannot create records for another company');
  }
  return user.companyId;
}

export const isAdmin = (user: AuthUser): boolean =>
  user.role === UserRole.CORPORATE_ADMIN || user.role === UserRole.COMPANY_ADMIN;

/**
 * For child records (property -> customer, work order -> property) corporate admins may omit
 * companyId; it is then taken from the parent record. Company admins always use their own
 * company. Either way the composite foreign key makes the DATABASE reject a parent that
 * belongs to a different company.
 */
export async function resolveChildCompanyId(
  user: AuthUser,
  requestedCompanyId: string | undefined,
  lookupParentCompanyId: () => Promise<string | undefined>,
): Promise<string> {
  if (user.role === UserRole.CORPORATE_ADMIN && !requestedCompanyId) {
    const parentCompanyId = await lookupParentCompanyId();
    if (!parentCompanyId) throw new NotFoundException('Parent record not found');
    return parentCompanyId;
  }
  return resolveTargetCompanyId(user, requestedCompanyId);
}
