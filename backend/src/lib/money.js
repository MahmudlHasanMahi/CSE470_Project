import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Largest value a Decimal(14, 2) column can hold.
const MAX_AMOUNT = new Prisma.Decimal('999999999999.99');

export const ZERO = new Prisma.Decimal(0);
export const dec = (v) => new Prisma.Decimal(v ?? 0);

// Parses a positive money amount with at most 2 decimal places.
// Accepts numbers or numeric strings; never goes through floating point maths.
export function parsePositiveAmount(value, field = 'amount') {
  const text = typeof value === 'number' ? String(value) : String(value ?? '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new BadRequestException(
      `${field} must be a positive number with at most 2 decimal places`,
    );
  }
  const amount = new Prisma.Decimal(text);
  if (amount.lte(0)) throw new BadRequestException(`${field} must be greater than 0`);
  if (amount.gt(MAX_AMOUNT)) throw new BadRequestException(`${field} is too large`);
  return amount;
}

// Decimal -> "1234.50" for JSON responses (keeps paisa exact).
export const money = (v) => dec(v).toFixed(2);
