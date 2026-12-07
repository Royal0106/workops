import { BadRequestException } from '@nestjs/common';
import { Validate, ValidatorConstraint, ValidatorConstraintInterface } from 'class-validator';

export const DATE_ONLY_MESSAGE = 'scheduledDate must be a valid calendar date in YYYY-MM-DD format';

export function parseDateOnly(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return date;
}

export function toDateOnly(value: string): Date {
  const date = parseDateOnly(value);
  if (!date) throw new BadRequestException(DATE_ONLY_MESSAGE);
  return date;
}

@ValidatorConstraint({ name: 'isDateOnly', async: false })
class DateOnlyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return parseDateOnly(value) !== null;
  }

  defaultMessage(): string {
    return DATE_ONLY_MESSAGE;
  }
}

export const IsDateOnly = () => Validate(DateOnlyConstraint);
