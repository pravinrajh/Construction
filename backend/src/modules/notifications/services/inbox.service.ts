import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { NotificationRecord } from '../../../shared/types/office.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { listPending } from '../../approvals/services/pending.service.js';
import { emailConfigured } from './email.service.js';
import { EMAIL_SETTING, emailOn, eventConfigOf, eventSetting, NOTIFICATION_EVENTS, settingsOf, type EventConfig } from './notification-config.js';
import { overdueTitle, waitingBody, waitingTitle } from './notify.service.js';

const KEEP_DAYS = 60;

const recent = (store: DataStore, tenantId: string, userId: string) =>
  store.office.notifications.list(tenantId, { where: { userId }, range: { field: 'createdAt', from: new Date(Date.now() - KEEP_DAYS * 86_400_000) } });

/** An approval notice is done once that step has been decided, whoever decided it. */
async function settle(store: DataStore, tenantId: string, items: NotificationRecord[]): Promise<void> {
  const notices = items.filter((item) => item.readAt === null && (item.event === 'approval_needed' || item.event === 'sla_overdue'));
  if (notices.length === 0) {
    return;
  }
  const open = new Set((await listPending(store, tenantId)).flatMap((item) => [`${waitingTitle(item)}|${waitingBody(item)}`.slice(0, 200), overdueTitle(item).slice(0, 200)]));
  for (const notice of notices) {
    const key = notice.event === 'sla_overdue' ? notice.title : `${notice.title}|${notice.body ?? ''}`.slice(0, 200);
    if (!open.has(key)) {
      const readAt = new Date();
      await store.office.notifications.update(tenantId, notice.id, { readAt });
      notice.readAt = readAt;
    }
  }
}

/** The signed-in person's own notifications, newest first. */
export async function listInbox(store: DataStore, tenantId: string, userId: string, unreadOnly: boolean) {
  const all = await recent(store, tenantId, userId);
  await settle(store, tenantId, all);
  const shown = (unreadOnly ? all.filter((item) => item.readAt === null) : all).reverse().slice(0, 100);
  return {
    unread: all.filter((item) => item.readAt === null).length,
    notifications: shown.map((item) => ({ id: item.id, event: item.event, title: item.title, body: item.body, link: item.link, read: item.readAt !== null, createdAt: item.createdAt.toISOString() })),
  };
}

export async function markRead(store: DataStore, tenantId: string, userId: string, id: string | null) {
  const items = (await recent(store, tenantId, userId)).filter((item) => item.readAt === null && (id === null || item.id === id));
  for (const item of items) {
    await store.office.notifications.update(tenantId, item.id, { readAt: new Date() });
  }
  return listInbox(store, tenantId, userId, false);
}

export async function getNotificationSettings(store: DataStore, tenantId: string, canEdit: boolean) {
  const settings = await settingsOf(store, tenantId);
  return {
    email: { enabled: emailOn(settings), configured: emailConfigured() },
    events: NOTIFICATION_EVENTS.map((event) => ({ ...event, ...eventConfigOf(settings, event.key) })),
    roles: (await store.access.listRoles(tenantId)).map((role) => ({ id: role.id, name: role.name })),
    can: { edit: canEdit },
  };
}

export async function updateNotificationSettings(
  store: DataStore,
  tenantId: string,
  actorUserId: string,
  input: { email: boolean; events: ({ key: string } & EventConfig)[] },
  meta: RequestMeta,
) {
  const roles = new Set((await store.access.listRoles(tenantId)).map((role) => role.id));
  const changes: Record<string, string> = { [EMAIL_SETTING]: String(input.email) };
  for (const { key, ...config } of input.events) {
    if (!NOTIFICATION_EVENTS.some((event) => event.key === key)) {
      throw new AppError(422, 'UNKNOWN_EVENT', `"${key}" is not a notification.`);
    }
    if (config.roleIds.some((id) => !roles.has(id))) {
      throw new AppError(422, 'UNKNOWN_ROLE', 'Choose roles of this company.');
    }
    changes[eventSetting(key)] = JSON.stringify(config);
  }
  await store.transaction(async (transaction) => {
    await transaction.settings.upsert(tenantId, changes);
    await transaction.audit.write({
      tenantId, actorUserId, action: 'settings.notifications_updated', entityType: 'settings', entityId: tenantId,
      metadata: { email: String(input.email), off: input.events.filter((event) => !event.enabled).map((event) => event.key).join(', ') }, meta,
    });
  });
  return getNotificationSettings(store, tenantId, true);
}
