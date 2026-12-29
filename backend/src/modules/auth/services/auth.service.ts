import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { hashPassword, verifyPassword } from '../../../shared/utils/password.js';
import {
  accessTokenTtlSeconds,
  createOpaqueToken,
  hashOpaqueToken,
  refreshTokenExpiresAt,
  signAccessToken,
} from '../../../shared/utils/tokens.js';
import { PASSWORD_RESET_TTL_MS } from '../../../shared/constants/security.js';
import type {
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
} from '../validators/auth.schema.js';
import { loadSessionView, type SessionView } from '../../tenants/services/tenant-context.js';

export type PasswordResetMailer = {
  send(input: { email: string; token: string }): Promise<void>;
};

export type AuthResult = SessionView & {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
};

async function issueSession(
  store: DataStore,
  userId: string,
  activeTenantId: string | null,
  meta: RequestMeta,
): Promise<AuthResult> {
  const refreshToken = createOpaqueToken();
  const session = await store.sessions.create({
    userId,
    tokenHash: hashOpaqueToken(refreshToken),
    expiresAt: refreshTokenExpiresAt(),
    activeTenantId,
    meta,
  });
  const accessToken = signAccessToken({
    sub: userId,
    sid: session.id,
    tid: activeTenantId,
  });
  const view = await loadSessionView(store, userId, activeTenantId);

  return {
    accessToken,
    expiresIn: accessTokenTtlSeconds(),
    refreshToken,
    ...view,
  };
}

export async function registerUser(
  store: DataStore,
  input: RegisterInput,
  meta: RequestMeta,
): Promise<AuthResult> {
  const passwordHash = await hashPassword(input.password);
  const user = await store.users.create({
    email: input.email,
    passwordHash,
    firstName: input.firstName,
    lastName: input.lastName,
    status: 'ACTIVE',
    platformRole: 'NONE',
  });

  await store.audit.write({
    tenantId: null,
    actorUserId: user.id,
    action: 'auth.register',
    entityType: 'user',
    entityId: user.id,
    meta,
  });

  return issueSession(store, user.id, null, meta);
}

export async function loginUser(
  store: DataStore,
  input: LoginInput,
  meta: RequestMeta,
): Promise<AuthResult> {
  const user = await store.users.findByEmail(input.email);
  const passwordMatches = await verifyPassword(input.password, user?.passwordHash ?? null);

  if (!user || !passwordMatches || user.status !== 'ACTIVE') {
    await store.audit.write({
      tenantId: null,
      actorUserId: user?.id ?? null,
      action: 'auth.login_failed',
      entityType: 'user',
      entityId: user?.id ?? null,
      metadata: { email: input.email },
      meta,
    });
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  await store.audit.write({
    tenantId: null,
    actorUserId: user.id,
    action: 'auth.login',
    entityType: 'user',
    entityId: user.id,
    meta,
  });

  return issueSession(store, user.id, null, meta);
}

export async function refreshSession(
  store: DataStore,
  refreshToken: string,
  meta: RequestMeta,
): Promise<AuthResult> {
  const current = await store.sessions.findByTokenHash(hashOpaqueToken(refreshToken));

  if (!current) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Refresh token is not valid.');
  }

  if (current.revokedAt || current.replacedById) {
    await store.sessions.revokeAllForUser(current.userId, new Date());
    throw new AppError(401, 'REFRESH_REUSE', 'Refresh token is no longer valid.');
  }

  if (current.expiresAt <= new Date()) {
    await store.sessions.revoke(current.id, new Date());
    throw new AppError(401, 'REFRESH_EXPIRED', 'Refresh token has expired.');
  }

  const user = await store.users.findById(current.userId);
  if (!user || user.status !== 'ACTIVE') {
    await store.sessions.revoke(current.id, new Date());
    throw new AppError(401, 'UNAUTHENTICATED', 'Refresh token is not valid.');
  }

  const refreshTokenNext = createOpaqueToken();
  const replacement = await store.transaction(async (transaction) => {
    const created = await transaction.sessions.create({
      userId: current.userId,
      tokenHash: hashOpaqueToken(refreshTokenNext),
      expiresAt: refreshTokenExpiresAt(),
      activeTenantId: current.activeTenantId,
      meta,
    });
    await transaction.sessions.markReplaced(current.id, created.id, new Date());
    return created;
  });

  const accessToken = signAccessToken({
    sub: user.id,
    sid: replacement.id,
    tid: replacement.activeTenantId,
  });
  const view = await loadSessionView(store, user.id, replacement.activeTenantId);

  return {
    accessToken,
    expiresIn: accessTokenTtlSeconds(),
    refreshToken: refreshTokenNext,
    ...view,
  };
}

export async function logoutSession(
  store: DataStore,
  input: { sessionId: string | null; refreshToken: string | null },
  meta: RequestMeta,
): Promise<void> {
  const now = new Date();

  if (input.sessionId) {
    const session = await store.sessions.findById(input.sessionId);
    if (session && !session.revokedAt) {
      await store.sessions.revoke(session.id, now);
      await store.audit.write({
        tenantId: session.activeTenantId,
        actorUserId: session.userId,
        action: 'auth.logout',
        entityType: 'session',
        entityId: session.id,
        meta,
      });
    }
  }

  if (input.refreshToken) {
    const session = await store.sessions.findByTokenHash(hashOpaqueToken(input.refreshToken));
    if (session && !session.revokedAt) {
      await store.sessions.revoke(session.id, now);
    }
  }
}

export async function currentSession(
  store: DataStore,
  userId: string,
  activeTenantId: string | null,
): Promise<SessionView> {
  return loadSessionView(store, userId, activeTenantId);
}

export async function forgotPassword(
  store: DataStore,
  mailer: PasswordResetMailer,
  input: ForgotPasswordInput,
  meta: RequestMeta,
): Promise<{ message: string }> {
  const user = await store.users.findByEmail(input.email);

  if (user && user.passwordHash && user.status !== 'DISABLED') {
    const token = createOpaqueToken();
    const now = new Date();
    await store.transaction(async (transaction) => {
      await transaction.resets.invalidateActive(user.id, now);
      await transaction.resets.create({
        userId: user.id,
        tokenHash: hashOpaqueToken(token),
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
      });
    });
    await mailer.send({ email: user.email, token });
    await store.audit.write({
      tenantId: null,
      actorUserId: user.id,
      action: 'auth.password_reset_requested',
      entityType: 'user',
      entityId: user.id,
      meta,
    });
  }

  return {
    message: 'If an account exists for that email, password reset instructions have been sent.',
  };
}

export async function resetPassword(
  store: DataStore,
  input: ResetPasswordInput,
  meta: RequestMeta,
): Promise<{ message: string }> {
  const reset = await store.resets.findValid(hashOpaqueToken(input.token), new Date());
  if (!reset) {
    throw new AppError(400, 'RESET_TOKEN_INVALID', 'This reset link is invalid or has expired.');
  }

  const user = await store.users.findById(reset.userId);
  if (!user || user.status === 'DISABLED') {
    throw new AppError(400, 'RESET_TOKEN_INVALID', 'This reset link is invalid or has expired.');
  }

  const passwordHash = await hashPassword(input.password);
  const now = new Date();
  await store.transaction(async (transaction) => {
    await transaction.users.updatePassword(user.id, passwordHash, true);
    await transaction.resets.markUsed(reset.id, now);
    await transaction.sessions.revokeAllForUser(user.id, now);
  });

  await store.audit.write({
    tenantId: null,
    actorUserId: user.id,
    action: 'auth.password_reset',
    entityType: 'user',
    entityId: user.id,
    meta,
  });

  return { message: 'Password has been reset. Sign in with the new password.' };
}
