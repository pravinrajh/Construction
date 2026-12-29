import { env } from '../../../config/env/index.js';
import { logger } from '../../../config/logger/index.js';
import { smtpSender, type EmailSender } from '../../../services/notification/smtp.js';
import type { DataStore } from '../../../shared/types/data-store.js';

const MAX_ATTEMPTS = 5;
const STALE_MS = 48 * 60 * 60 * 1000;

let sender: EmailSender | null =
  env.SMTP_HOST && env.SMTP_FROM ? smtpSender({ host: env.SMTP_HOST, port: env.SMTP_PORT, user: env.SMTP_USER, password: env.SMTP_PASSWORD, from: env.SMTP_FROM }) : null;

export const emailConfigured = () => sender !== null;

/** Tests, or another mail provider. */
export function useEmailSender(next: EmailSender | null): void {
  sender = next;
}

/** Sends what is waiting. A failure is tried again later; nothing older than two days goes out. */
export async function sendPendingEmails(store: DataStore, tenantId: string, now = new Date()): Promise<number> {
  if (!sender) {
    return 0;
  }
  let sent = 0;
  for (const email of await store.office.emails.list(tenantId, { where: { status: 'PENDING' } })) {
    if (now.getTime() - email.createdAt.getTime() > STALE_MS) {
      await store.office.emails.update(tenantId, email.id, { status: 'SKIPPED', lastError: 'Too old to send.' });
      continue;
    }
    const user = await store.users.findById(email.userId);
    if (!user || user.status !== 'ACTIVE') {
      await store.office.emails.update(tenantId, email.id, { status: 'SKIPPED', lastError: 'The user is not active.' });
      continue;
    }
    try {
      await sender({ to: user.email, subject: email.subject, text: email.body });
      await store.office.emails.update(tenantId, email.id, { status: 'SENT', sentAt: new Date(), attempts: email.attempts + 1, lastError: null });
      sent += 1;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'Unknown error';
      const attempts = email.attempts + 1;
      await store.office.emails.update(tenantId, email.id, { attempts, lastError: reason.slice(0, 500), status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING' });
      logger.warn('Notification email failed', { emailId: email.id, attempts, reason });
    }
  }
  return sent;
}
