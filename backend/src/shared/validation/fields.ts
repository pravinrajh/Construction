import { z } from 'zod';

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null));

export const requiredDate = (message = 'Enter a valid date.') => z.string().trim().refine(isIsoDate, message);

export const optionalDate = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || isIsoDate(value), 'Enter a valid date.');

export const optionalMoney = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter an amount with up to 2 decimal places.');

export const optionalUuid = z
  .uuid()
  .nullish()
  .transform((value) => value ?? null);

const emptyToNull = (value: unknown) => (value === '' || value === undefined ? null : value);

export const queryText = z.preprocess(emptyToNull, z.union([z.null(), z.string().trim().min(1).max(200)]));
export const queryUuid = z.preprocess(emptyToNull, z.union([z.null(), z.uuid()]));
export const queryEnum = <T extends readonly [string, ...string[]]>(values: T) =>
  z.preprocess(emptyToNull, z.union([z.null(), z.enum(values)]));
export const pageFields = {
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
};
