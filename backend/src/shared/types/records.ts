export type UserStatus = 'INVITED' | 'ACTIVE' | 'LOCKED' | 'DISABLED';
export type PlatformRole = 'NONE' | 'SUPER_ADMIN';
export type TenantStatus = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';
export type MembershipStatus = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'REMOVED';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'REVOKED';
export type PlanStatus = 'ACTIVE' | 'ARCHIVED';
export type BillingInterval = 'MONTHLY' | 'YEARLY';

export type PublicUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  status: UserStatus;
  platformRole: PlatformRole;
};

export type UserWithSecret = PublicUser & {
  passwordHash: string | null;
};

export type Address = {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export type TenantRecord = {
  id: string;
  code: string;
  slug: string;
  name: string;
  email: string | null;
  phone: string | null;
  address: Address;
  registrationNumber: string | null;
  status: TenantStatus;
  settings: Record<string, string>;
  createdAt: Date;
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

export type SessionRecord = {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  activeTenantId: string | null;
};

export type InvitationRecord = {
  id: string;
  tenantId: string;
  tenantName: string;
  email: string;
  roleCode: string;
  tokenHash: string;
  status: InvitationStatus;
  expiresAt: Date;
  invitedById: string;
};

export type PlanRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  billingInterval: BillingInterval;
  priceAmount: string;
  currency: string;
  status: PlanStatus;
};

export type RoleRecord = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  /** Active or invited memberships that hold the role. */
  memberCount: number;
};

export type MemberRecord = {
  membershipId: string;
  userId: string;
  status: MembershipStatus;
  joinedAt: Date | null;
  roleIds: string[];
};

export type RequestMeta = {
  ipAddress: string | null;
  userAgent: string | null;
};
