import { randomBytes } from 'node:crypto';

export function slugify(value: string): string {
  const slug = value
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 80);

  return slug || 'company';
}

export function createTenantCode(name: string): string {
  const prefix = name.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'TNT';
  const suffix = randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${suffix}`;
}
