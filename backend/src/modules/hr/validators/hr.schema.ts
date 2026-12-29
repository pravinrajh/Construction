import { z } from 'zod';
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  HR_MASTER_KINDS,
  HR_RECORD_STATUSES,
  HR_REQUEST_STATUSES,
  PUNCH_TYPES,
  SITE_ASSIGNMENT_STATUSES,
} from '../../../shared/types/hr.js';
import { optionalDate, optionalText, optionalUuid, pageFields, queryEnum, queryText, queryUuid, requiredDate } from '../../../shared/validation/fields.js';

const time = (label: string) => z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, `${label}: use HH:MM (24 hour).`);
const name = (label: string, max = 120) => z.string().trim().min(1, `Enter the ${label}.`).max(max);
const remarksToReject = (value: { decision: string; remarks: string | null }) => value.decision === 'APPROVE' || value.remarks !== null;
export const decisionSchema = z
  .object({ decision: z.enum(['APPROVE', 'REJECT']), remarks: optionalText(1000) })
  .refine(remarksToReject, { message: 'Give a reason to reject.', path: ['remarks'] });
export const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Give a reason.').max(1000) });

// ---------- masters ----------

export const masterSchema = z.object({ kind: z.enum(HR_MASTER_KINDS), name: name('name') });
export const masterUpdateSchema = z.object({ name: name('name'), status: z.enum(HR_RECORD_STATUSES) });

const coordinate = (min: number, max: number, label: string) =>
  z
    .number()
    .min(min, `${label} must be between ${min} and ${max}.`)
    .max(max, `${label} must be between ${min} and ${max}.`)
    .nullish()
    .transform((value) => value ?? null);

export const siteSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1, 'Enter a site code.')
      .max(32)
      .regex(/^[A-Za-z0-9-]+$/, 'Use letters, numbers and dashes only.')
      .transform((value) => value.toUpperCase()),
    name: name('site name', 200),
    projectId: optionalUuid,
    address: optionalText(500),
    latitude: coordinate(-90, 90, 'Latitude'),
    longitude: coordinate(-180, 180, 'Longitude'),
    radiusM: z.number().int('Radius must be whole metres.').min(20, 'Radius must be at least 20 m.').max(10_000, 'Radius cannot exceed 10 km.'),
    status: z.enum(HR_RECORD_STATUSES).default('ACTIVE'),
  })
  .refine((value) => (value.latitude === null) === (value.longitude === null), { message: 'Enter both latitude and longitude, or neither.', path: ['longitude'] });

export const holidaySchema = z.object({ date: requiredDate('Enter the holiday date.'), name: name('holiday name') });

export const leaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'Enter a code, e.g. CL.')
    .max(16)
    .regex(/^[A-Za-z0-9]+$/, 'Use letters and numbers only.')
    .transform((value) => value.toUpperCase()),
  name: name('leave type name', 100),
  annualDays: z.number().min(0).max(366).multipleOf(0.5, 'Use whole or half days.'),
  paid: z.boolean(),
  allowHalfDay: z.boolean(),
  status: z.enum(HR_RECORD_STATUSES).default('ACTIVE'),
});

export const hrRulesSchema = z.object({
  outOfRadius: z.enum(['EXCEPTION', 'BLOCK']),
  shiftStart: time('Shift start'),
  shiftEnd: time('Shift end'),
  lateGraceMinutes: z.number().int().min(0).max(240),
  weeklyOffs: z.array(z.number().int().min(0).max(6)).max(6),
  defaultRadiusM: z.number().int().min(20).max(10_000),
}).refine((value) => value.shiftStart < value.shiftEnd, { message: 'Shift end must be after shift start.', path: ['shiftEnd'] });

// ---------- employees ----------

const profileFields = {
  firstName: name('first name', 100),
  lastName: optionalText(100),
  email: z
    .email('Enter a valid email.')
    .max(255)
    .nullish()
    .or(z.literal(''))
    .transform((value) => (value ? value.toLowerCase() : null)),
  mobile: optionalText(30),
  dateOfBirth: optionalDate,
  gender: optionalText(20),
  address: optionalText(500),
  emergencyContact: optionalText(200),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  userId: optionalUuid,
};

export const employeeSchema = z.object({
  ...profileFields,
  joiningDate: requiredDate('Enter the joining date.'),
  departmentId: optionalUuid,
  designationId: optionalUuid,
  managerId: optionalUuid,
});

export const employeeUpdateSchema = z.object({ ...profileFields, joiningDate: requiredDate('Enter the joining date.') });

export const employeeChangeSchema = z.object({
  departmentId: optionalUuid,
  designationId: optionalUuid,
  managerId: optionalUuid,
  effectiveDate: requiredDate('Enter the effective date.'),
  remarks: optionalText(1000),
});

export const separationSchema = z.object({
  separationDate: requiredDate('Enter the last working day.'),
  reason: z.string().trim().min(3, 'Give the reason for separation.').max(500),
});

export const rejoinSchema = z.object({ rejoinDate: requiredDate('Enter the rejoining date.'), remarks: optionalText(1000) });

export const employeeListSchema = z.object({
  q: queryText,
  status: queryEnum(EMPLOYEE_STATUSES),
  departmentId: queryUuid,
  siteId: queryUuid,
  ...pageFields,
});

export const allocationSchema = z.object({
  leaveTypeId: z.uuid(),
  year: z.number().int().min(2000).max(2100),
  days: z.number().min(0).max(366).multipleOf(0.5, 'Use whole or half days.'),
});

export const monthSchema = z.object({
  month: z
    .string()
    .trim()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-12.')
    .optional(),
});

// ---------- sites and assignments ----------

const validRange = (value: { validFrom: string; validTo: string | null }) => value.validTo === null || value.validTo >= value.validFrom;

export const assignmentSchema = z
  .object({ employeeId: z.uuid(), siteId: z.uuid(), validFrom: requiredDate('Enter the start date.'), validTo: optionalDate })
  .refine(validRange, { message: 'End date must be on or after the start date.', path: ['validTo'] });

export const siteRequestSchema = z
  .object({
    siteId: z.uuid(),
    validFrom: requiredDate('Enter the start date.'),
    validTo: optionalDate,
    reason: z.string().trim().min(3, 'Say why you need this site.').max(1000),
  })
  .refine(validRange, { message: 'End date must be on or after the start date.', path: ['validTo'] });

export const endAssignmentSchema = z.object({ validTo: requiredDate('Enter the last day at this site.') });

export const siteRequestListSchema = z.object({ status: queryEnum(SITE_ASSIGNMENT_STATUSES) });

// ---------- attendance ----------

export const punchSchema = z.object({
  siteId: z.uuid(),
  type: z.enum(PUNCH_TYPES),
  latitude: z.number().min(-90).max(90).nullish().transform((value) => value ?? null),
  longitude: z.number().min(-180).max(180).nullish().transform((value) => value ?? null),
  accuracyM: z.number().min(0).max(100_000).nullish().transform((value) => value ?? null),
  deviceRef: optionalText(255),
  note: optionalText(500),
});

export const regularisationSchema = z
  .object({
    workDate: requiredDate('Enter the date.'),
    siteId: optionalUuid,
    inTime: time('In time'),
    outTime: time('Out time'),
    reason: z.string().trim().min(3, 'Explain what happened.').max(1000),
  })
  .refine((value) => value.inTime < value.outTime, { message: 'Out time must be after in time.', path: ['outTime'] });

export const registerSchema = z.object({ date: requiredDate('Choose a date.'), siteId: queryUuid, departmentId: queryUuid });

// ---------- leave ----------

export const leaveRequestSchema = z
  .object({
    leaveTypeId: z.uuid(),
    fromDate: requiredDate('Enter the first day of leave.'),
    toDate: requiredDate('Enter the last day of leave.'),
    halfDay: z.boolean().default(false),
    reason: z.string().trim().min(3, 'Give a reason.').max(1000),
  })
  .refine((value) => value.toDate >= value.fromDate, { message: 'The last day must be on or after the first day.', path: ['toDate'] });

export const leaveOnBehalfSchema = leaveRequestSchema.and(z.object({ employeeId: z.uuid() }));

export const leaveListSchema = z.object({ status: queryEnum(HR_REQUEST_STATUSES), employeeId: queryUuid });

export type MasterInput = z.output<typeof masterSchema>;
export type MasterUpdateInput = z.output<typeof masterUpdateSchema>;
export type SiteInput = z.output<typeof siteSchema>;
export type HolidayInput = z.output<typeof holidaySchema>;
export type LeaveTypeInput = z.output<typeof leaveTypeSchema>;
export type HrRulesInput = z.output<typeof hrRulesSchema>;
export type EmployeeInput = z.output<typeof employeeSchema>;
export type EmployeeUpdateInput = z.output<typeof employeeUpdateSchema>;
export type EmployeeChangeInput = z.output<typeof employeeChangeSchema>;
export type SeparationInput = z.output<typeof separationSchema>;
export type RejoinInput = z.output<typeof rejoinSchema>;
export type EmployeeListInput = z.output<typeof employeeListSchema>;
export type AllocationInput = z.output<typeof allocationSchema>;
export type AssignmentInput = z.output<typeof assignmentSchema>;
export type SiteRequestInput = z.output<typeof siteRequestSchema>;
export type PunchInput = z.output<typeof punchSchema>;
export type RegularisationInput = z.output<typeof regularisationSchema>;
export type RegisterInput = z.output<typeof registerSchema>;
export type LeaveRequestInput = z.output<typeof leaveRequestSchema>;
export type LeaveListInput = z.output<typeof leaveListSchema>;
export type DecisionInput = z.output<typeof decisionSchema>;
