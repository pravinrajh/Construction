import { z } from 'zod';
import { PROJECT_ROLES, PROJECT_STATUSES, RISK_LEVELS, RISK_STATUSES } from '../../../shared/types/projects.js';
import { optionalDate, optionalText, pageFields, queryEnum, queryText, requiredDate } from '../../../shared/validation/fields.js';

const percent = z
  .string()
  .trim()
  .nullish()
  .transform((value) => (value && value.length > 0 ? value : null))
  .refine((value) => value === null || (/^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100), 'Enter a percentage from 0 to 100.');

const optionalEmail = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((value) => (value && value.length > 0 ? value.toLowerCase() : null))
  .refine((value) => value === null || z.email().safeParse(value).success, 'Enter a valid email address.');

const detailFields = {
  name: z.string().trim().min(2).max(200),
  clientContact: optionalText(150),
  clientEmail: optionalEmail,
  clientMobile: optionalText(30),
  siteAddress: z.string().trim().min(3, 'Enter the site address.').max(500),
  city: optionalText(100),
  state: optionalText(100),
  startDate: requiredDate('Enter the start date.'),
  endDate: requiredDate('Enter the planned end date.'),
  paymentTerms: optionalText(5000),
  advancePercent: percent,
  retentionPercent: percent,
  defectLiabilityMonths: z.coerce.number().int().min(0).max(120).nullish().transform((value) => value ?? null),
  commercialNotes: optionalText(5000),
};

const datesInOrder = (value: { startDate: string; endDate: string }) => value.endDate >= value.startDate;
const datesMessage = { message: 'The end date cannot be before the start date.', path: ['endDate'] };

export const projectCreateSchema = z
  .object({
    tenderId: z.uuid(),
    ...detailFields,
    projectHeadId: z.uuid('Choose the Project Head.'),
    projectManagerId: z.uuid('Choose the Project Manager.'),
    siteEngineerIds: z.array(z.uuid()).min(1, 'Assign at least one Site Engineer.').max(20),
  })
  .refine(datesInOrder, datesMessage);

export const projectUpdateSchema = z.object(detailFields).refine(datesInOrder, datesMessage);

export const projectListSchema = z.object({
  q: queryText,
  status: queryEnum(PROJECT_STATUSES),
  ...pageFields,
});

export const teamAssignSchema = z
  .object({
    userId: z.uuid(),
    role: z.enum(PROJECT_ROLES),
    validFrom: optionalDate,
    validTo: optionalDate,
  })
  .refine((value) => !value.validFrom || !value.validTo || value.validTo >= value.validFrom, {
    message: 'The end date cannot be before the start date.',
    path: ['validTo'],
  });

export const approvalDecisionSchema = z
  .object({
    decision: z.enum(['APPROVE', 'SEND_BACK']),
    remarks: optionalText(2000),
  })
  .refine((value) => value.decision === 'APPROVE' || value.remarks !== null, {
    message: 'Remarks are required when sending back.',
    path: ['remarks'],
  });

export const projectStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'CLOSED']),
  remarks: optionalText(5000),
});

export const milestoneSchema = z
  .object({
    name: z.string().trim().min(2).max(200),
    plannedStart: requiredDate('Enter the planned start.'),
    plannedEnd: requiredDate('Enter the planned end.'),
    weight: z.coerce.number().int().min(1).max(100).default(1),
    notes: optionalText(1000),
  })
  .refine((value) => value.plannedEnd >= value.plannedStart, {
    message: 'The planned end cannot be before the planned start.',
    path: ['plannedEnd'],
  });

export const milestoneProgressSchema = z.object({
  progress: z.coerce.number().int().min(0).max(100),
  actualEnd: optionalDate,
});

export const riskSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: optionalText(2000),
  severity: z.enum(RISK_LEVELS),
  likelihood: z.enum(RISK_LEVELS),
  mitigation: optionalText(2000),
  ownerUserId: z.uuid(),
  status: z.enum(RISK_STATUSES).default('OPEN'),
});

export type ProjectCreateInput = z.output<typeof projectCreateSchema>;
export type ProjectUpdateInput = z.output<typeof projectUpdateSchema>;
export type ProjectListInput = z.output<typeof projectListSchema>;
export type TeamAssignInput = z.output<typeof teamAssignSchema>;
export type ApprovalDecisionInput = z.output<typeof approvalDecisionSchema>;
export type ProjectStatusInput = z.output<typeof projectStatusSchema>;
export type MilestoneInput = z.output<typeof milestoneSchema>;
export type MilestoneProgressInput = z.output<typeof milestoneProgressSchema>;
export type RiskInput = z.output<typeof riskSchema>;
