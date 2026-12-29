import { z } from 'zod';

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

const addressSchema = z.object({
  line1: z.string().trim().max(200).optional(),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
  country: z.string().trim().max(100).optional(),
});

export const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(200),
  email: emailSchema.optional(),
  phone: z.string().trim().min(5).max(30).optional(),
  address: addressSchema.optional(),
  registrationNumber: z.string().trim().min(1).max(100).optional(),
  settings: z.record(z.string().trim().min(1).max(100), z.string().max(5000)).optional(),
});

export const updateTenantSchema = createTenantSchema.partial().refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Provide at least one field to update.' },
);

export const switchTenantSchema = z.object({
  tenantId: z.uuid(),
});

export const invitationSchema = z.object({
  email: emailSchema,
  roleCode: z.string().trim().min(1).max(100).optional(),
});

export const invitationTokenSchema = z.object({
  token: z.string().trim().min(20).max(200),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(50),
});

export type CreateTenantInput = z.infer<typeof createTenantSchema>;
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;
export type InvitationInput = z.infer<typeof invitationSchema>;
