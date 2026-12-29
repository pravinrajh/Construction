import { z } from 'zod';
import { LEAD_SORT_FIELDS, LEAD_SOURCES, LEAD_STATUSES, PROJECT_TYPES } from '../../../shared/types/leads.js';

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null));

const optionalDate = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || isIsoDate(value), 'Enter a valid date.');

const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((value) => (value && value.length > 0 ? value.toLowerCase() : null))
  .refine((value) => value === null || z.email().safeParse(value).success, 'Enter a valid email address.');

const optionalPhone = z
  .string()
  .trim()
  .max(30)
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine(
    (value) => value === null || (/^[0-9+\-().\s]+$/.test(value) && value.replace(/\D/g, '').length >= 7),
    'Enter a valid phone number.',
  );

const optionalMoney = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter an amount with up to 2 decimal places.');

export const leadBodySchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    source: z.enum(LEAD_SOURCES),
    leadDate: z.string().trim().refine(isIsoDate, 'Enter a valid lead date.'),
    ownerUserId: z.uuid(),
    companyName: z.string().trim().min(2).max(200),
    contactPerson: z.string().trim().min(2).max(150),
    designation: optionalText(150),
    email: optionalEmail,
    mobile: optionalPhone,
    alternateNumber: optionalPhone,
    projectName: z.string().trim().min(2).max(200),
    projectLocation: optionalText(200),
    city: optionalText(100),
    state: optionalText(100),
    projectType: z.enum(PROJECT_TYPES),
    interiorScope: optionalText(500),
    mepScope: optionalText(500),
    hvacScope: optionalText(500),
    expectedValue: optionalMoney,
    scopeDescription: optionalText(5000),
    expectedClosureDate: optionalDate,
    nextFollowUpDate: optionalDate,
    remarks: optionalText(5000),
  })
  .refine((value) => value.email !== null || value.mobile !== null, {
    message: 'Enter an email or a mobile number.',
    path: ['email'],
  });

export const duplicateCheckSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  email: optionalEmail,
  mobile: optionalPhone,
  projectName: z.string().trim().min(1).max(200),
  excludeLeadId: z.uuid().nullish().transform((value) => value ?? null),
});

export const leadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  remarks: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((value) => (value && value.length > 0 ? value : null)),
});

const emptyToNull = (value: unknown) => (value === '' || value === undefined ? null : value);
const nullableDate = z.union([z.null(), z.string().trim().refine(isIsoDate, 'Enter a valid date.')]);

export const leadListSchema = z.object({
  q: z.preprocess(emptyToNull, z.union([z.null(), z.string().trim().min(1).max(200)])),
  status: z.preprocess(emptyToNull, z.union([z.null(), z.enum(LEAD_STATUSES)])),
  source: z.preprocess(emptyToNull, z.union([z.null(), z.enum(LEAD_SOURCES)])),
  ownerUserId: z.preprocess(emptyToNull, z.union([z.null(), z.uuid()])),
  leadDateFrom: z.preprocess(emptyToNull, nullableDate),
  leadDateTo: z.preprocess(emptyToNull, nullableDate),
  followUpDate: z.preprocess(emptyToNull, nullableDate),
  includeArchived: z
    .preprocess((value) => value === true || value === 'true', z.boolean())
    .default(false),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(LEAD_SORT_FIELDS).default('createdAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export type LeadBody = z.output<typeof leadBodySchema>;
export type DuplicateCheckInput = z.output<typeof duplicateCheckSchema>;
export type LeadStatusInput = z.output<typeof leadStatusSchema>;
export type LeadListInput = z.output<typeof leadListSchema>;
