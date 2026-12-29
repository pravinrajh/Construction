import { z } from 'zod';

export const rulesSchema = z.object({
  values: z.record(z.string().max(100), z.string().trim().max(100)).refine((value) => Object.keys(value).length > 0, 'Change at least one rule.'),
});

export const roleSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).nullish().transform((value) => value || null),
  permissions: z.array(z.string().max(100)).max(200),
});

export const memberRolesSchema = z.object({ roleIds: z.array(z.uuid()).min(1, 'Choose at least one role.').max(20) });
export const memberStatusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date.');
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === '' || value === undefined ? null : value), z.union([z.null(), schema]));

export const auditListSchema = z.object({
  entityType: optional(z.string().max(100)),
  actorUserId: optional(z.uuid()),
  from: optional(isoDate),
  to: optional(isoDate),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(25),
});

export type RoleInput = z.output<typeof roleSchema>;
export type AuditListInput = z.output<typeof auditListSchema>;
