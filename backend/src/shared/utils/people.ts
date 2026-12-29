import type { DataStore } from '../types/data-store.js';
import type { PublicUser } from '../types/records.js';

export type Person = { id: string; name: string; email: string };

export async function loadPeople(store: DataStore, ids: readonly (string | null)[]): Promise<Map<string, PublicUser>> {
  const wanted = [...new Set(ids.filter((id): id is string => typeof id === 'string'))];
  const users = await store.users.findManyByIds(wanted);
  return new Map(users.map((user) => [user.id, user]));
}

export function personOf(users: Map<string, PublicUser>, id: string): Person {
  const user = users.get(id);
  if (!user) {
    return { id, name: 'Unknown user', email: '' };
  }
  const name = [user.firstName, user.lastName].filter((part) => part && part.length > 0).join(' ');
  return { id: user.id, name: name || user.email, email: user.email };
}

export function maybePerson(users: Map<string, PublicUser>, id: string | null): Person | null {
  return id ? personOf(users, id) : null;
}

/** Owners must be active members of the company. */
export async function isActiveMember(store: DataStore, tenantId: string, userId: string): Promise<boolean> {
  const owners = await store.leads.listOwners(tenantId);
  return owners.some((owner) => owner.id === userId);
}

export function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00.000Z`) - Date.parse(`${fromIso}T00:00:00.000Z`)) / 86_400_000);
}
