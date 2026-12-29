import { z } from 'zod';
import { HR_RECORD_STATUSES } from '../../../shared/types/hr.js';
import { PAY_COMPONENT_KINDS, PAY_COMPONENT_METHODS } from '../../../shared/types/office.js';

const amount = (label: string) => z.string().trim().regex(/^\d{1,10}(\.\d{1,2})?$/, `${label}: enter a number with up to 2 decimals.`);
const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Choose a month.');
const remarks = z.preprocess((value) => (value === undefined || value === '' ? null : value), z.string().trim().max(2000).nullable());

export const componentSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{1,20}$/, 'Code: use letters, digits or underscore.'),
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  kind: z.enum(PAY_COMPONENT_KINDS),
  method: z.enum(PAY_COMPONENT_METHODS),
  baseComponentId: z.uuid().nullable().default(null),
  defaultValue: amount('Default value').default('0'),
  maxAmount: amount('Maximum').nullable().default(null),
  proRata: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
  status: z.enum(HR_RECORD_STATUSES).default('ACTIVE'),
});

export const salarySchema = z.object({
  month,
  lines: z.array(z.object({ componentId: z.uuid(), value: amount('Value') })).min(1, 'Add at least one component.').max(50),
});

export const runSchema = z.object({ month });

export const adjustmentsSchema = z.object({
  adjustments: z
    .array(z.object({ kind: z.enum(PAY_COMPONENT_KINDS), label: z.string().trim().min(2, 'Describe the line.').max(100), amount: amount('Amount').refine((value) => Number(value) > 0, 'Amount must be more than zero.') }))
    .max(20),
});

export const payrollDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'SEND_BACK']), remarks })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, { message: 'A reason is required to send back.', path: ['remarks'] });

export type ComponentInput = z.output<typeof componentSchema>;
export type SalaryInput = z.output<typeof salarySchema>;
export type AdjustmentsInput = z.output<typeof adjustmentsSchema>;
export type PayrollDecisionInput = z.output<typeof payrollDecisionSchema>;
