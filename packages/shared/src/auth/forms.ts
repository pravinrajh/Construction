import { z } from 'zod';

const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.'));

export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters.')
  .max(72, 'Use at most 72 characters.')
  .regex(/[A-Za-z]/, 'Include a letter.')
  .regex(/[0-9]/, 'Include a number.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(72),
});

export const registerSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name.').max(100),
  lastName: z.string().trim().min(1, 'Enter your last name.').max(100),
  email: emailSchema,
  password: passwordSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z.object({
  password: passwordSchema,
});

export const createCompanySchema = z.object({
  name: z.string().trim().min(2, 'Enter the company name.').max(200),
  email: emailSchema,
  phone: z.string().trim().min(5, 'Enter a phone number.').max(30),
  line1: z.string().trim().min(1, 'Enter the address.').max(200),
  city: z.string().trim().min(1, 'Enter the city.').max(100),
  country: z.string().trim().min(1, 'Enter the country.').max(100),
  registrationNumber: z.string().trim().min(1, 'Enter the registration number.').max(100),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
export type CreateCompanyValues = z.infer<typeof createCompanySchema>;
