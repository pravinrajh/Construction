import { z } from 'zod';
import { PO_CHARGE_TYPES } from '../../../shared/types/office.js';
import { PO_STATUSES, RFQ_STATUSES } from '../../../shared/types/procurement.js';
import { optionalDate, optionalText, pageFields, queryEnum, queryText, queryUuid, requiredDate } from '../../../shared/validation/fields.js';

const money = (label: string) =>
  z
    .string()
    .trim()
    .refine((value) => /^\d{1,12}(\.\d{1,2})?$/.test(value), `${label}: enter an amount with up to 2 decimals.`);
const positiveMoney = (label: string) => money(label).refine((value) => Number(value) > 0, `${label} must be above 0.`);
const percent = z
  .string()
  .trim()
  .refine((value) => /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100, 'Enter a tax % between 0 and 100.');
const quantity = z
  .string()
  .trim()
  .refine((value) => /^\d{1,10}(\.\d{1,3})?$/.test(value) && Number(value) > 0, 'Enter a quantity above 0 with up to 3 decimals.');
const days = z.coerce.number().int().min(0).max(3650).nullish().transform((value) => value ?? null);

export const reviewSchema = z
  .object({ decision: z.enum(['ACCEPT', 'SEND_BACK', 'REJECT']), remarks: optionalText(2000) })
  .refine((value) => value.decision === 'ACCEPT' || value.remarks !== null, {
    message: 'Give a reason to send back or reject.',
    path: ['remarks'],
  });

export const reviewListSchema = z.object({ status: queryEnum(['PENDING', 'ACCEPTED'] as const) });

export const openLinesSchema = z.object({ projectId: queryUuid });

export const rfqSchema = z.object({
  projectId: z.uuid(),
  title: z.string().trim().min(3, 'Give the RFQ a title.').max(200),
  dueDate: requiredDate('Enter the date quotations are due.'),
  notes: optionalText(2000),
  indentLineIds: z.array(z.uuid()).min(1, 'Choose at least one indent line.').max(200),
  vendorIds: z.array(z.uuid()).min(1, 'Invite at least one vendor.').max(30),
});

export const quoteSchema = z
  .object({
    declined: z.boolean().default(false),
    quoteRef: optionalText(100),
    quoteDate: optionalDate,
    freight: money('Freight').default('0'),
    otherCharges: money('Other charges').default('0'),
    deliveryDays: days,
    paymentTerms: optionalText(500),
    validityDays: days,
    remarks: optionalText(1000),
    lines: z.array(z.object({ rfqLineId: z.uuid(), rate: positiveMoney('Rate'), taxPercent: percent })).max(200).default([]),
  })
  .refine((value) => value.declined || value.lines.length > 0, { message: 'Enter a rate for at least one line.', path: ['lines'] });

export const awardSchema = z.object({
  awards: z
    .array(z.object({ rfqLineId: z.uuid(), rfqVendorId: z.uuid(), justification: optionalText(1000) }))
    .min(1, 'Award at least one line.')
    .max(200),
  deliveryDate: optionalDate,
});

export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(2000) });

export const rfqListSchema = z.object({ q: queryText, status: queryEnum(RFQ_STATUSES), projectId: queryUuid, ...pageFields });

const charges = z
  .array(
    z
      .object({ type: z.enum(PO_CHARGE_TYPES), description: optionalText(300), amount: positiveMoney('Charge amount') })
      .refine((value) => value.type !== 'OTHER' || value.description !== null, { message: 'Describe the other charge.', path: ['description'] }),
  )
  .max(30);

export const poCreateSchema = z.object({
  vendorId: z.uuid('Choose a vendor.'),
  reason: z.string().trim().min(5, 'Say why no RFQ is needed.').max(1000),
  deliveryLocation: z.string().trim().min(2, 'Enter the delivery location.').max(300),
  deliveryDate: requiredDate('Enter the delivery date.'),
  paymentTerms: optionalText(1000),
  otherTerms: optionalText(5000),
  charges: charges.default([]),
  lines: z
    .array(z.object({ indentLineId: z.uuid(), quantity, rate: positiveMoney('Rate'), taxPercent: percent }))
    .min(1, 'Choose at least one indent line.')
    .max(200),
});

export const poTemplateSchema = z.object({
  name: z.string().trim().min(2, 'Give the template a name.').max(100),
  description: optionalText(300),
  vendorId: z.uuid().nullish().transform((value) => value ?? null),
  deliveryLocation: optionalText(300),
  deliveryDays: days,
  paymentTerms: optionalText(1000),
  otherTerms: optionalText(5000),
  taxPercent: percent,
  charges: charges.default([]),
  active: z.boolean().default(true),
});

export const poUpdateSchema = z.object({
  deliveryLocation: z.string().trim().min(2, 'Enter the delivery location.').max(300),
  deliveryDate: requiredDate('Enter the delivery date.'),
  paymentTerms: optionalText(1000),
  otherTerms: optionalText(5000),
  freight: money('Freight').default('0'),
  otherCharges: money('Other charges').default('0'),
  /** One line per charge. Without it, freight and otherCharges become the lines. */
  charges: charges.optional(),
  lines: z
    .array(z.object({ id: z.uuid(), quantity, rate: positiveMoney('Rate'), taxPercent: percent }))
    .min(1, 'A purchase order needs at least one line.')
    .max(200),
});

export const poDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'SEND_BACK', 'REJECT']), remarks: optionalText(2000) })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, {
    message: 'Remarks are required to send back or reject.',
    path: ['remarks'],
  });

export const poListSchema = z.object({
  q: queryText,
  status: queryEnum(PO_STATUSES),
  projectId: queryUuid,
  vendorId: queryUuid,
  rfqId: queryUuid,
  ...pageFields,
});

export type ReviewInput = z.output<typeof reviewSchema>;
export type RfqInput = z.output<typeof rfqSchema>;
export type QuoteInput = z.output<typeof quoteSchema>;
export type AwardInput = z.output<typeof awardSchema>;
export type RfqListInput = z.output<typeof rfqListSchema>;
export type PoCreateInput = z.output<typeof poCreateSchema>;
export type PoTemplateInput = z.output<typeof poTemplateSchema>;
export type PoUpdateInput = z.output<typeof poUpdateSchema>;
export type PoDecisionInput = z.output<typeof poDecisionSchema>;
export type PoListInput = z.output<typeof poListSchema>;
