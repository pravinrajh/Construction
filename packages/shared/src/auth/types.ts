export type UserStatus = 'INVITED' | 'ACTIVE' | 'LOCKED' | 'DISABLED';
export type PlatformRole = 'NONE' | 'SUPER_ADMIN';

export type PublicUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  status: UserStatus;
  platformRole: PlatformRole;
};
