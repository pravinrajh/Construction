import { z } from 'zod';
import { TENDER_STATUSES, WORK_PACKAGES } from '../../../shared/types/bd.js';
import {
  optionalDate,
  optionalText,
  optionalUuid,
  pageFields,
  queryEnum,
  queryText,
  queryUuid,
  requiredDate,
} from '../../../shared/validation/fields.js';

const packages = z
  .array(z.enum(WORK_PACKAGES))
  .min(1, 'Choose at least one package: Interior, MEP or HVAC.')
  .transform((values) => [...new Set(values)]);

const tenderFields = {
  title: z.string().trim().min(2).max(200),
  clientReference: optionalText(100),
  receivedDate: requiredDate('Enter the date the enquiry was received.'),
  submissionDueDate: optionalDate,
  packages,
  exclusions: optionalText(5000),
  validityDays: z.coerce.number().int().min(1).max(365).nullish().transform((value) => value ?? null),
  taxNotes: optionalText(1000),
  ownerUserId: optionalUuid,
};

export const tenderCreateSchema = z.object({
  opportunityId: z.uuid(),
  ...tenderFields,
});

export const tenderUpdateSchema = z.object({
  ...tenderFields,
  ownerUserId: z.uuid(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'CLARIFICATION', 'NEGOTIATION']),
  clarifications: optionalText(10000),
  negotiationNotes: optionalText(10000),
});

export const tenderListSchema = z.object({
  q: queryText,
  status: queryEnum(TENDER_STATUSES),
  ownerUserId: queryUuid,
  opportunityId: queryUuid,
  ...pageFields,
});

const quantity = z
  .string()
  .trim()
  .refine((value) => /^\d{1,10}(\.\d{1,3})?$/.test(value) && Number(value) > 0, 'Enter a quantity above 0 with up to 3 decimals.');
const rate = z
  .string()
  .trim()
  .refine((value) => /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter a rate with up to 2 decimals.');

export const quotationLineSchema = z.object({
  package: z.enum(WORK_PACKAGES),
  description: z.string().trim().min(2).max(1000),
  uom: z.string().trim().min(1).max(20),
  quantity,
  rate,
  assumptions: optionalText(1000),
});

export const quotationBodySchema = z.object({
  isFinal: z.boolean().default(false),
  quotationDate: requiredDate('Enter the quotation date.'),
  changeSummary: optionalText(5000),
  taxPercent: z
    .string()
    .trim()
    .refine((value) => /^\d{1,2}(\.\d{1,2})?$/.test(value), 'Enter a tax percentage between 0 and 99.99.')
    .default('18'),
  lines: z.array(quotationLineSchema).max(500).optional(),
});

export const tenderOutcomeSchema = z
  .object({
    outcome: z.enum(['WIN', 'LOSS']),
    lossReason: optionalText(500),
    closureNotes: z.string().trim().min(3, 'Closure notes are required.').max(5000),
  })
  .refine((value) => value.outcome === 'WIN' || value.lossReason !== null, {
    message: 'A loss reason is required.',
    path: ['lossReason'],
  });

export type TenderCreateInput = z.output<typeof tenderCreateSchema>;
export type TenderUpdateInput = z.output<typeof tenderUpdateSchema>;
export type TenderListInput = z.output<typeof tenderListSchema>;
export type QuotationBody = z.output<typeof quotationBodySchema>;
export type TenderOutcomeInput = z.output<typeof tenderOutcomeSchema>;
