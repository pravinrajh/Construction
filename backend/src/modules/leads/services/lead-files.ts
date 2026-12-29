import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../../../shared/errors/app-error.js';
import { assertFile, extensionFor, safeFileName, type UploadedFile } from '../../../shared/utils/file-storage.js';

export const leadStorageRoot = path.resolve(process.cwd(), 'storage', 'leads');

export type UploadedLeadFile = UploadedFile;
export { assertFile as assertLeadFile, extensionFor, safeFileName };

export async function writeLeadFile(tenantId: string, leadId: string, extension: string, bytes: Buffer): Promise<{
  storedName: string;
  storagePath: string;
}> {
  const storedName = `${randomUUID()}${extension}`;
  const directory = path.join(leadStorageRoot, tenantId, leadId);
  const storagePath = path.join(directory, storedName);
  await mkdir(directory, { recursive: true });
  await writeFile(storagePath, bytes);
  return { storedName, storagePath };
}

export async function removeLeadFile(storagePath: string): Promise<void> {
  const resolved = path.resolve(storagePath);
  if (!resolved.startsWith(`${leadStorageRoot}${path.sep}`)) {
    return;
  }
  await rm(resolved, { force: true });
}

export async function readLeadFile(storagePath: string): Promise<Buffer> {
  const resolved = path.resolve(storagePath);
  if (!resolved.startsWith(`${leadStorageRoot}${path.sep}`)) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
  }
  try {
    return await readFile(resolved);
  } catch {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
  }
}
