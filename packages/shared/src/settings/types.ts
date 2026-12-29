import type { LeadPerson } from '../leads/types.js';
import type { MembershipStatus } from '../tenants/types.js';

export type RuleFieldView = {
  key: string;
  label: string;
  help: string;
  default: string;
  value: string;
} & (
  | { type: 'number'; min: number; max: number; integer: boolean; unit: string }
  | { type: 'select'; options: { value: string; label: string }[] }
  | { type: 'time' }
  | { type: 'days' }
  | { type: 'prefix' }
  | { type: 'text'; max: number; required: boolean }
);

export type RuleGroupView = { key: string; title: string; description: string; fields: RuleFieldView[] };
export type CompanyRules = { groups: RuleGroupView[]; sampleCode: string; can: { edit: boolean } };

export type RoleView = { id: string; code: string; name: string; description: string | null; isSystem: boolean; permissions: string[]; memberCount: number };
export type RoleInput = { name: string; description: string | null; permissions: string[] };
export type RolesView = { roles: RoleView[]; permissions: { code: string; name: string }[]; can: { manage: boolean } };

export type RoleBrief = { id: string; code: string; name: string };
export type MemberView = { membershipId: string; user: LeadPerson; status: MembershipStatus; joinedAt: string | null; roles: RoleBrief[]; isMe: boolean };
export type PendingInvitation = { id: string; email: string; role: string; invitedBy: LeadPerson | null; expiresAt: string; expired: boolean };
export type MembersView = { members: MemberView[]; invitations: PendingInvitation[]; roles: RoleBrief[]; can: { invite: boolean; manage: boolean } };

export type AuditEntryView = { id: string; action: string; entityType: string; actor: LeadPerson | null; metadata: Record<string, unknown> | null; createdAt: string };
export type AuditPage = { entries: AuditEntryView[]; total: number; page: number; pageSize: number };
