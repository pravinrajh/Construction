import type { PublicUser } from '../auth/types.js';

export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';

export type Address = {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export type TenantSummary = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: Address;
  registrationNumber: string | null;
  status: TenantStatus;
  settings: Record<string, string>;
};

export type CompanyMembership = {
  tenantId: string;
  code: string;
  name: string;
  tenantStatus: TenantStatus;
  membershipId: string;
  membershipStatus: MembershipStatus;
  roles: string[];
};

export type SessionView = {
  user: PublicUser;
  activeTenant: TenantSummary | null;
  roles: string[];
  permissions: string[];
  companies: CompanyMembership[];
};

export type SessionPayload = SessionView & {
  accessToken: string;
  expiresIn: number;
};

export type InvitationPreview = {
  tenantId: string;
  tenantName: string;
  email: string;
  roleCode: string;
  status: string;
  expiresAt: string;
};
