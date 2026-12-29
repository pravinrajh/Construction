import { logger } from '../../../config/logger/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { audienceUsers, listPending, loadDirectory, slaClock } from '../../approvals/services/pending.service.js';
import { localDateOf } from '../../hr/services/hr-shared.js';
import { sendPendingEmails } from './email.service.js';
import { deliver, overdueTitle, type Notice } from './notify.service.js';

/** Follow-ups due and approvals past their SLA. Safe to run often: each reminder is written once. */
export async function remindTenant(store: DataStore, tenantId: string, now = new Date()): Promise<number> {
  const today = localDateOf(now);
  const directory = await loadDirectory(store, tenantId);
  const notices: Notice[] = [];

  const byOwner = new Map<string, { code: string; companyName: string; due: string }[]>();
  for (const lead of await store.leads.listFollowUpsDue(tenantId, { from: null, to: today, ownerUserId: null, limit: 500 })) {
    byOwner.set(lead.ownerUserId, [...(byOwner.get(lead.ownerUserId) ?? []), { code: lead.code, companyName: lead.companyName, due: lead.nextFollowUpDate ?? today }]);
  }
  for (const [ownerUserId, leads] of byOwner) {
    const overdue = leads.filter((lead) => lead.due < today).length;
    const parts = [leads.length - overdue > 0 ? `${leads.length - overdue} due today` : null, overdue > 0 ? `${overdue} overdue` : null].filter(Boolean);
    notices.push({
      event: 'follow_up', users: [ownerUserId], title: `Follow-ups: ${parts.join(', ')}`,
      body: `${leads.slice(0, 5).map((lead) => `${lead.code} ${lead.companyName}`).join(' · ')}${leads.length > 5 ? ` · and ${leads.length - 5} more` : ''}`,
      link: 'follow-ups:', dedupeKey: `follow-ups:${today}`,
    });
  }

  const items = await listPending(store, tenantId);
  const clock = await slaClock(store, tenantId, items, now);
  for (const item of items.filter((entry) => clock.overdue(entry.since))) {
    notices.push({
      event: 'sla_overdue', users: await audienceUsers(store, tenantId, directory, item.audience), title: overdueTitle(item),
      body: `${item.about} · ${clock.waited(item.since)} working hours, ${clock.rules.hours} allowed`, link: item.link, personal: item.personal,
      dedupeKey: `sla:${item.link}:${item.code}:${item.since.getTime()}`.slice(0, 150),
    });
  }
  return deliver(store, tenantId, directory, notices, null);
}

/** One pass over every active company. */
export async function runReminders(store: DataStore, now = new Date()): Promise<void> {
  for (let skip = 0; ; skip += 100) {
    const { tenants } = await store.tenants.list(skip, 100);
    for (const tenant of tenants.filter((item) => item.status === 'ACTIVE')) {
      try {
        await remindTenant(store, tenant.id, now);
        await sendPendingEmails(store, tenant.id, now);
      } catch (error) {
        logger.error('Reminders failed for a company', { tenantId: tenant.id, error });
      }
    }
    if (tenants.length < 100) {
      return;
    }
  }
}
