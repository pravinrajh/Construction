import { z } from 'zod';
import { VENDOR_DOCUMENT_TYPES, VENDOR_STATUSES } from '../../../shared/types/masters.js';
import { optionalDate, optionalText, pageFields, queryEnum, queryText, queryUuid } from '../../../shared/validation/fields.js';

const upper = (max: number, pattern: RegExp, message: string) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value.toUpperCase() : null))
    .refine((value) => value === null || pattern.test(value), message);

const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((value) => (value && value.length > 0 ? value.toLowerCase() : null))
  .refine((value) => value === null || z.email().safeParse(value).success, 'Enter a valid email address.');

export const vendorSchema = z.object({
  legalName: z.string().trim().min(2).max(200),
  tradeName: optionalText(200),
  gstin: upper(15, /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid 15-character GSTIN.'),
  pan: upper(10, /^[A-Z]{5}\d{4}[A-Z]$/, 'Enter a valid 10-character PAN.'),
  contactPerson: optionalText(150),
  email: optionalEmail,
  phone: optionalText(30),
  addressLine1: optionalText(200),
  addressLine2: optionalText(200),
  city: optionalText(100),
  state: optionalText(100),
  postalCode: upper(12, /^\d{6}$/, 'Enter a 6-digit PIN code.'),
  paymentTerms: optionalText(1000),
  creditDays: z.coerce.number().int().min(0).max(365).nullish().transform((value) => value ?? null),
  categoryIds: z.array(z.uuid()).max(50).default([]),
  bankName: optionalText(150),
  bankAccountName: optionalText(200),
  bankAccountNumber: upper(30, /^\d{6,20}$/, 'Enter the account number using digits only.'),
  bankIfsc: upper(11, /^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC.'),
});

export const vendorListSchema = z.object({
  q: queryText,
  status: queryEnum(VENDOR_STATUSES),
  categoryId: queryUuid,
  selectable: z.preprocess((value) => value === true || value === 'true', z.boolean()).default(false),
  ...pageFields,
});

export const vendorDecisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'SEND_BACK']), remarks: optionalText(2000) })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, {
    message: 'Remarks are required when sending back.',
    path: ['remarks'],
  });

export const vendorReasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(1000) });

export const vendorDocumentSchema = z
  .object({
    docType: z.enum(VENDOR_DOCUMENT_TYPES),
    docNumber: optionalText(100),
    validFrom: optionalDate,
    validTo: optionalDate,
    notes: optionalText(500),
  })
  .refine((value) => !value.validFrom || !value.validTo || value.validTo >= value.validFrom, {
    message: 'Valid until cannot be before valid from.',
    path: ['validTo'],
  });

export type VendorInput = z.output<typeof vendorSchema>;
export type VendorListInput = z.output<typeof vendorListSchema>;
export type VendorDecisionInput = z.output<typeof vendorDecisionSchema>;
export type VendorDocumentInput = z.output<typeof vendorDocumentSchema>;
