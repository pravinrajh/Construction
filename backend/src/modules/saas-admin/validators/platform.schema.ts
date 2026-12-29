import { z } from 'zod';

export const tenantStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED', 'CANCELLED']),
});

export const planSchema = z.object({
  code: z.string().trim().min(2).max(50),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(500).nullable().optional(),
  billingInterval: z.enum(['MONTHLY', 'YEARLY']),
  priceAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string().trim().length(3).toUpperCase(),
});

export const updatePlanSchema = planSchema.partial().omit({ code: true }).refine(
  (value) => Object.keys(value).length > 0,
  { message: 'Provide at least one field to update.' },
);

export type PlanInput = z.infer<typeof planSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
