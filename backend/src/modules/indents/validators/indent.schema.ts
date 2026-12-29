import { z } from 'zod';
import { INDENT_STATUSES } from '../../../shared/types/indents.js';
import { optionalText, pageFields, queryEnum, queryText, queryUuid, requiredDate } from '../../../shared/validation/fields.js';

const quantity = z
  .string()
  .trim()
  .refine((value) => /^\d{1,10}(\.\d{1,3})?$/.test(value) && Number(value) > 0, 'Enter a quantity above 0 with up to 3 decimals.');

export const indentLineSchema = z
  .object({
    boqItemId: z.uuid().nullish().transform((value) => value ?? null),
    materialId: z.uuid().nullish().transform((value) => value ?? null),
    quantity,
    rate: z
      .string()
      .trim()
      .nullish()
      .transform((value) => (value && value.length > 0 ? value : null))
      .refine((value) => value === null || /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter a rate with up to 2 decimals.'),
    remarks: optionalText(500),
  })
  .refine((value) => value.boqItemId !== null || value.materialId !== null, {
    message: 'Choose a BOQ item, or a catalogue material for a non-BOQ item.',
    path: ['boqItemId'],
  })
  .refine((value) => value.boqItemId !== null || value.rate !== null, {
    message: 'Enter an estimated rate for a non-BOQ item.',
    path: ['rate'],
  });

export const indentSchema = z.object({
  projectId: z.uuid(),
  requiredBy: requiredDate('Enter the date the material is needed by.'),
  deliveryLocation: z.string().trim().min(2, 'Enter where it should be delivered.').max(300),
  purpose: z.string().trim().min(3, 'Explain what the material is for.').max(1000),
  lines: z.array(indentLineSchema).min(1, 'Add at least one line.').max(200),
});

export const indentUpdateSchema = indentSchema.omit({ projectId: true });

export const indentDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'SEND_BACK', 'REJECT']), remarks: optionalText(2000) })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, {
    message: 'Remarks are required to send back or reject.',
    path: ['remarks'],
  });

export const indentCancelSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(2000) });

export const indentListSchema = z.object({
  q: queryText,
  status: queryEnum(INDENT_STATUSES),
  projectId: queryUuid,
  ...pageFields,
});

export type IndentInput = z.output<typeof indentSchema>;
export type IndentUpdateInput = z.output<typeof indentUpdateSchema>;
export type IndentLineInput = z.output<typeof indentLineSchema>;
export type IndentDecisionInput = z.output<typeof indentDecisionSchema>;
export type IndentListInput = z.output<typeof indentListSchema>;
