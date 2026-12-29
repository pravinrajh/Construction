import type { AccessClaims } from '../shared/utils/tokens.js';
import type { PublicUser } from '../shared/types/records.js';

export type AuthContext = {
  claims: AccessClaims;
  user: PublicUser;
  sessionId: string;
  activeTenantId: string | null;
};

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
