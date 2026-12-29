import { z } from 'zod';
import { optionalText, pageFields, queryEnum, queryText, queryUuid } from '../../../shared/validation/fields.js';

export const categorySchema = z.object({ name: z.string().trim().min(2).max(100) });

export const materialSchema = z.object({
  description: z.string().trim().min(2, 'Describe the material.').max(300),
  specification: optionalText(1000),
  uom: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .transform((value) => value.toUpperCase()),
  categoryId: z.uuid('Choose a category.'),
  hsnCode: z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null))
    .refine((value) => value === null || /^\d{4}(\d{2})?(\d{2})?$/.test(value), 'HSN/SAC code must be 4, 6 or 8 digits.'),
  gstRate: z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null))
    .refine((value) => value === null || ['0', '0.25', '3', '5', '12', '18', '28'].includes(String(Number(value))), 'Choose a GST slab: 0, 0.25, 3, 5, 12, 18 or 28.'),
  aliases: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
  status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
});

export const materialListSchema = z.object({
  q: queryText,
  categoryId: queryUuid,
  status: queryEnum(['ACTIVE', 'INACTIVE'] as const),
  ...pageFields,
});

export type MaterialInput = z.output<typeof materialSchema>;
export type MaterialListInput = z.output<typeof materialListSchema>;
