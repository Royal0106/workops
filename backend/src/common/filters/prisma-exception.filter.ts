import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Response } from 'express';
import { Prisma } from '../../generated/prisma/client';

/** Friendly messages for constraints defined in our migrations (never echo raw DB text). */
const CONSTRAINT_MESSAGES: Record<string, string> = {
  properties_company_customer_fkey: 'The customer does not exist in this company',
  work_orders_company_property_fkey: 'The property does not exist in this company',
  work_orders_company_technician_fkey: 'The technician does not exist in this company',
  work_orders_technician_must_be_active_technician: 'The assigned user must be an active technician',
  work_orders_completed_at_matches_status: 'completedAt must be set exactly when the status is COMPLETED',
  work_orders_scheduled_date_required: 'Scheduled work orders must have a scheduledDate',
  users_company_required_for_role: 'Company administrators and technicians must belong to a company',
  users_email_lowercase: 'Email must be lower-case',
  company_ownership_immutable: 'The company of an existing record cannot be changed',
};

/** Walks the error / cause chain looking for a PostgreSQL SQLSTATE and constraint name. */
function extractPgDetails(error: unknown): { sqlState?: string; constraint?: string } {
  const seen = new Set<unknown>();
  let sqlState: string | undefined;
  let constraint: string | undefined;
  const visit = (value: unknown, depth: number) => {
    if (!value || typeof value !== 'object' || seen.has(value) || depth > 6) return;
    seen.add(value);
    const obj = value as Record<string, unknown>;
    for (const key of ['originalCode', 'code', 'sqlState']) {
      const v = obj[key];
      if (!sqlState && typeof v === 'string' && /^[0-9A-Z]{5}$/.test(v) && !v.startsWith('P')) sqlState = v;
    }
    for (const key of ['constraint', 'originalMessage', 'message']) {
      const v = obj[key];
      if (!constraint && typeof v === 'string') {
        const hit = Object.keys(CONSTRAINT_MESSAGES).find((name) => v.includes(name));
        if (hit) constraint = hit;
        else if (key === 'constraint' && v) constraint = v;
      }
      if (!constraint && v && typeof v === 'object' && 'index' in (v as object)) {
        const idx = (v as { index?: unknown }).index;
        if (typeof idx === 'string') constraint = idx;
      }
    }
    for (const child of Object.values(obj)) visit(child, depth + 1);
    if (value instanceof Error && value.cause) visit(value.cause, depth + 1);
  };
  visit(error, 0);
  return { sqlState, constraint };
}

/**
 * Global filter. HttpExceptions pass through unchanged; database errors are translated
 * to safe 4xx responses; everything else becomes a generic 500. Internal details
 * (SQL, stack traces, connection strings) are logged server-side only.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      res.status(status).json(
        typeof body === 'string' ? { statusCode: status, message: body } : body,
      );
      return;
    }

    const mapped = this.mapDatabaseError(exception);
    if (mapped) {
      this.logger.warn(`Database constraint rejected request: ${mapped.log}`);
      res.status(mapped.status).json({ statusCode: mapped.status, message: mapped.message });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    });
  }

  private mapDatabaseError(error: unknown): { status: number; message: string; log: string } | null {
    const isPrismaError =
      error instanceof Prisma.PrismaClientKnownRequestError ||
      error instanceof Prisma.PrismaClientUnknownRequestError ||
      (error instanceof Error && error.name === 'DriverAdapterError');
    if (!isPrismaError) return null;

    const prismaCode = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined;
    const { sqlState, constraint } = extractPgDetails(error);
    const log = `prisma=${prismaCode ?? '-'} sqlstate=${sqlState ?? '-'} constraint=${constraint ?? '-'}`;
    const friendly = constraint ? CONSTRAINT_MESSAGES[constraint] : undefined;

    if (prismaCode === 'P2025') return { status: 404, message: 'Record not found', log };
    if (prismaCode === 'P2002' || sqlState === '23505') {
      return { status: 409, message: 'A record with the same unique value already exists', log };
    }
    if (prismaCode === 'P2003' || sqlState === '23503') {
      return { status: 400, message: friendly ?? 'A referenced record does not exist or belongs to another company', log };
    }
    if (sqlState === '23514' || prismaCode === 'P2004') {
      return { status: 400, message: friendly ?? 'The request violates a data integrity rule', log };
    }
    if (sqlState === '22P02' || prismaCode === 'P2023') {
      return { status: 400, message: 'Invalid identifier format', log };
    }
    return null;
  }
}
