import { z } from 'zod';
import { LEAD_SOURCES, LEAD_STATUSES, PROJECT_TYPES } from './catalog.js';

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
    .transform((value) => (value.length === 0 ? null : value));

const optionalDate = z
  .string()
  .trim()
  .refine((value) => value === '' || isIsoDate(value), 'Enter a valid date.')
  .transform((value) => (value === '' ? null : value));

const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .refine((value) => value === '' || z.email().safeParse(value).success, 'Enter a valid email address.')
  .transform((value) => (value === '' ? null : value.toLowerCase()));

const optionalPhone = z
  .string()
  .trim()
  .max(30)
  .refine(
    (value) => value === '' || (/^[0-9+\-().\s]+$/.test(value) && value.replace(/\D/g, '').length >= 7),
    'Enter a valid phone number.',
  )
  .transform((value) => (value === '' ? null : value));

const optionalMoney = z
  .string()
  .trim()
  .refine((value) => value === '' || /^\d{1,12}(\.\d{1,2})?$/.test(value), 'Enter an amount with up to 2 decimal places.')
  .transform((value) => (value === '' ? null : value));

export const leadFormSchema = z
  .object({
    title: z.string().trim().min(2, 'Enter a lead title.').max(200),
    source: z.enum(LEAD_SOURCES, 'Select a lead source.'),
    leadDate: z.string().trim().refine(isIsoDate, 'Enter a valid lead date.'),
    ownerUserId: z.uuid('Select a lead owner.'),
    companyName: z.string().trim().min(2, 'Enter the company name.').max(200),
    contactPerson: z.string().trim().min(2, 'Enter the contact person.').max(150),
    designation: optionalText(150),
    email: optionalEmail,
    mobile: optionalPhone,
    alternateNumber: optionalPhone,
    projectName: z.string().trim().min(2, 'Enter the project name.').max(200),
    projectLocation: optionalText(200),
    city: optionalText(100),
    state: optionalText(100),
    projectType: z.enum(PROJECT_TYPES, 'Select a project type.'),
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

export type LeadFormInput = z.input<typeof leadFormSchema>;
export type LeadFormValues = z.output<typeof leadFormSchema>;

export const leadStatusFormSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  remarks: z
    .string()
    .trim()
    .max(500)
    .transform((value) => (value.length === 0 ? null : value)),
});

export type LeadStatusFormInput = z.input<typeof leadStatusFormSchema>;
export type LeadStatusFormValues = z.output<typeof leadStatusFormSchema>;
