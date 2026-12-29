import type { DataStore } from '../../../shared/types/data-store.js';

/** The kinds of notification a company can switch and route (BRD 9: recipients must be configurable). */
export const NOTIFICATION_EVENTS = [
  { key: 'approval_needed', label: 'Approval waiting', help: 'Something needs a decision.', to: 'Whoever can approve the current step', personal: false },
  { key: 'decision', label: 'Approved, sent back or rejected', help: 'Includes the reason given.', to: 'The person who raised it', personal: false },
  { key: 'major_exception', label: 'Major BOQ exception', help: 'Material on an indent goes beyond the major exception % (30% by default).', to: 'Director, MD and the Project Head', personal: false },
  { key: 'progress', label: 'Next step ready', help: 'A tender is won, a purchase order is released, an invoice is verified.', to: 'The team that acts next', personal: false },
  { key: 'assignment', label: 'Assigned to you', help: 'A lead or a project role is given to someone.', to: 'The person assigned', personal: false },
  { key: 'follow_up', label: 'Follow-up reminder', help: 'Once a day for leads due today or overdue.', to: 'Lead owner', personal: false },
  { key: 'sla_overdue', label: 'Approval past SLA', help: 'Once per step, when the working hours allowed are used up.', to: 'Whoever can approve the current step', personal: false },
  { key: 'payslip', label: 'Payslip ready', help: 'When payroll is approved.', to: 'Each employee', personal: true },
] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number]['key'];

export type EventConfig = { enabled: boolean; email: boolean; roleIds: string[] };

export const EMAIL_SETTING = 'notify_email';
export const eventSetting = (event: string) => `notify_event_${event}`;

export function eventConfigOf(settings: Record<string, string>, event: string): EventConfig {
  try {
    const stored = JSON.parse(settings[eventSetting(event)] ?? '{}') as Partial<EventConfig>;
    return {
      enabled: stored.enabled !== false,
      email: stored.email !== false,
      roleIds: Array.isArray(stored.roleIds) ? stored.roleIds.filter((id): id is string => typeof id === 'string') : [],
    };
  } catch {
    return { enabled: true, email: true, roleIds: [] };
  }
}

export const emailOn = (settings: Record<string, string>) => settings[EMAIL_SETTING] === 'true';

export async function settingsOf(store: DataStore, tenantId: string): Promise<Record<string, string>> {
  return (await store.tenants.findById(tenantId))?.settings ?? {};
}
