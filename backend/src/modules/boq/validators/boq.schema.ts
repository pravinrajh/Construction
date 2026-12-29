import { z } from 'zod';
import { WORK_PACKAGES } from '../../../shared/types/bd.js';
import { optionalText, requiredDate } from '../../../shared/validation/fields.js';

const quantity = z
  .string()
  .trim()
  .refine((value) => /^\d{1,10}(\.\d{1,3})?$/.test(value), 'Enter a quantity with up to 3 decimals.');
const rate = z
  .string()
  .trim()
  .refine((value) => /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter a rate with up to 2 decimals.');

export const boqNewLineSchema = z.object({
  package: z.enum(WORK_PACKAGES),
  materialId: z.uuid('Choose a material from the catalogue.'),
  description: optionalText(500),
  specification: optionalText(1000),
  quantity,
  rate,
  remarks: optionalText(500),
});

export const boqLineUpdateSchema = z.object({
  description: z.string().trim().min(2).max(500),
  specification: optionalText(1000),
  quantity,
  rate,
  remarks: optionalText(500),
});

export const boqVersionCreateSchema = z.object({
  reason: optionalText(2000),
  effectiveDate: z
    .string()
    .trim()
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null)),
  lines: z.array(boqNewLineSchema).max(1000).default([]),
});

export const boqVersionUpdateSchema = z.object({
  reason: z.string().trim().min(3, 'Give the reason for this revision.').max(2000),
  effectiveDate: requiredDate('Enter the effective date.'),
});

export const boqDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'SEND_BACK']), remarks: optionalText(2000) })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, {
    message: 'Remarks are required when sending back.',
    path: ['remarks'],
  });

export type BoqNewLineInput = z.output<typeof boqNewLineSchema>;
export type BoqLineUpdateInput = z.output<typeof boqLineUpdateSchema>;
export type BoqVersionCreateInput = z.output<typeof boqVersionCreateSchema>;
export type BoqVersionUpdateInput = z.output<typeof boqVersionUpdateSchema>;
export type BoqDecisionInput = z.output<typeof boqDecisionSchema>;
