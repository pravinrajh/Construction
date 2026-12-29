import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';
import { AppError } from '../errors/app-error.js';

const MAX_BYTES = 10 * 1024 * 1024;

const ALLOWED_TYPES = new Map<string, string>([
  ['application/pdf', '.pdf'],
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['application/msword', '.doc'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', '.docx'],
  ['application/vnd.ms-excel', '.xls'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xlsx'],
]);

export type UploadedFile = { originalName: string; mimeType: string; size: number; bytes: Buffer };

export function extensionFor(mimeType: string): string {
  const extension = ALLOWED_TYPES.get(mimeType);
  if (!extension) {
    throw new AppError(422, 'FILE_TYPE_NOT_ALLOWED', 'Upload a PDF, image, Word, or Excel file.');
  }
  return extension;
}

export function assertFile(file: UploadedFile | undefined): UploadedFile {
  if (!file || file.size < 1) {
    throw new AppError(422, 'FILE_REQUIRED', 'Choose a file to upload.');
  }
  if (file.size > MAX_BYTES) {
    throw new AppError(413, 'FILE_TOO_LARGE', 'Each file must be 10 MB or smaller.');
  }
  const named = path.extname(file.originalName).toLowerCase();
  if (ALLOWED_TYPES.get(file.mimeType) !== (named === '.jpeg' ? '.jpg' : named)) {
    throw new AppError(422, 'FILE_TYPE_NOT_ALLOWED', 'Upload a PDF, image, Word, or Excel file.');
  }
  return file;
}

export function safeFileName(fileName: string): string {
  const base = path.basename(fileName).replace(/[^\w.\- ()]+/g, '_').slice(0, 200);
  return base.length > 0 ? base : 'document';
}

const storageRoot = path.resolve(process.cwd(), 'storage');

/** Where files are kept. Records hold only the key, so object storage can replace this without a data change. */
export const fileStorage = {
  async write(folder: readonly string[], mimeType: string, bytes: Buffer): Promise<string> {
    const key = [...folder, `${randomUUID()}${extensionFor(mimeType)}`].join('/');
    const target = locate(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes);
    return key;
  },
  async read(key: string): Promise<Buffer> {
    try {
      return await readFile(locate(key));
    } catch {
      throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
    }
  },
  async remove(key: string): Promise<void> {
    await rm(locate(key), { force: true });
  },
};

function locate(key: string): string {
  const target = path.resolve(storageRoot, key);
  if (!target.startsWith(`${storageRoot}${path.sep}`)) {
    throw new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document was not found.');
  }
  return target;
}

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1 } });

/** Reads one file from the "file" field into memory. */
export const acceptUpload: RequestHandler = (request: Request, response: Response, next: NextFunction) => {
  upload.single('file')(request, response, (error: unknown) => {
    if (!error) {
      next();
    } else if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      next(new AppError(413, 'FILE_TOO_LARGE', 'Each file must be 10 MB or smaller.'));
    } else {
      next(new AppError(422, 'FILE_UPLOAD_FAILED', 'The file could not be uploaded.'));
    }
  });
};

export function uploadOf(request: Request): UploadedFile | undefined {
  const file = request.file;
  return file ? { originalName: file.originalname, mimeType: file.mimetype, size: file.size, bytes: file.buffer } : undefined;
}

export function sendFile(response: Response, file: { fileName: string; mimeType: string; bytes: Buffer | string }): void {
  const ascii = file.fileName.replace(/[^\x20-\x7e]|["\\]/g, '_');
  response.setHeader('Content-Type', file.mimeType);
  response.setHeader('Content-Disposition', `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.status(200).send(file.bytes);
}
