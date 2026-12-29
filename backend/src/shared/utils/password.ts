import bcrypt from 'bcrypt';
import { env } from '../../config/env/index.js';

function rounds(): number {
  return env.NODE_ENV === 'test' ? 4 : 12;
}

let dummyHash: Promise<string> | null = null;

function getDummyHash(): Promise<string> {
  dummyHash ??= bcrypt.hash('not-a-real-password', rounds());
  return dummyHash;
}

export function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, rounds());
}

export async function verifyPassword(password: string, passwordHash: string | null): Promise<boolean> {
  if (!passwordHash) {
    await bcrypt.compare(password, await getDummyHash());
    return false;
  }

  return bcrypt.compare(password, passwordHash);
}
