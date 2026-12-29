import { createHash, randomBytes } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../../config/env/index.js';
import { AppError } from '../errors/app-error.js';
import { durationToMs } from './duration.js';

const accessClaimsSchema = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  tid: z.uuid().nullable(),
});

export type AccessClaims = z.infer<typeof accessClaimsSchema>;

export function createOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashOpaqueToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function signAccessToken(claims: AccessClaims): string {
  return jwt.sign(claims, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  } as SignOptions);
}

export function verifyAccessToken(token: string): AccessClaims {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    const parsed = accessClaimsSchema.safeParse(decoded);

    if (!parsed.success) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
    }

    return parsed.data;
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (error instanceof jwt.TokenExpiredError) {
      throw new AppError(401, 'TOKEN_EXPIRED', 'Access token has expired.');
    }

    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  }
}

export function accessTokenTtlSeconds(): number {
  return Math.floor(durationToMs(env.JWT_ACCESS_EXPIRES_IN) / 1000);
}

export function refreshTokenExpiresAt(from = new Date()): Date {
  return new Date(from.getTime() + durationToMs(env.JWT_REFRESH_EXPIRES_IN));
}
