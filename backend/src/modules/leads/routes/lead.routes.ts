import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { requireAnyPermission, requirePermission } from '../../../middleware/permissions/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { AppError } from '../../../shared/errors/app-error.js';
import { sendData } from '../../../shared/responses/index.js';
import { PERMISSIONS } from '../../../shared/constants/security.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import {
  addLeadDocument,
  archiveLead,
  changeLeadStatus,
  checkLeadDuplicates,
  createLead,
  downloadLeadDocument,
  getLead,
  getLeadHistory,
  listLeadOwners,
  listLeads,
  summarizeLeads,
  updateLead,
} from '../services/lead.service.js';
import type { UploadedLeadFile } from '../services/lead-files.js';
import { listLeadFollowUps, logFollowUp } from '../services/follow-up.service.js';
import { followUpBodySchema } from '../validators/follow-up.schema.js';
import { duplicateCheckSchema, leadBodySchema, leadListSchema, leadStatusSchema } from '../validators/lead.schema.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

function metaOf(request: Request): RequestMeta {
  const userAgent = request.header('user-agent');
  return {
    ipAddress: request.ip ?? null,
    userAgent: userAgent ? userAgent.slice(0, 255) : null,
  };
}

function routeId(value: string | string[] | undefined, name: string): string {
  const id = Array.isArray(value) ? value[0] : value;
  if (!id) {
    throw new AppError(400, 'VALIDATION_ERROR', `Missing ${name}.`);
  }
  return id;
}

function contentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\w.\- ]+/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

function readUpload(request: Request): UploadedLeadFile | undefined {
  const file = request.file;
  if (!file) {
    return undefined;
  }
  return {
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
    bytes: file.buffer,
  };
}

function acceptUpload(request: Request, response: Response, next: NextFunction): void {
  upload.single('file')(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      next(new AppError(413, 'FILE_TOO_LARGE', 'Each file must be 10 MB or smaller.'));
      return;
    }
    next(new AppError(422, 'FILE_UPLOAD_FAILED', 'The file could not be uploaded.'));
  });
}

export function createLeadRouter(store: DataStore): Router {
  const router = Router();
  const requireAuth = createRequireAuth(store);
  const requireTenant = createRequireTenant(store);
  router.use(requireAuth, requireTenant);

  router.get('/summary', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      sendData(response, 200, await summarizeLeads(store, request.tenant!.tenantId));
    } catch (error) {
      next(error);
    }
  });

  router.get('/owners', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      sendData(response, 200, await listLeadOwners(store, request.tenant!.tenantId));
    } catch (error) {
      next(error);
    }
  });

  router.post(
    '/duplicate-check',
    requireAnyPermission([PERMISSIONS.leadsCreate, PERMISSIONS.leadsUpdate]),
    async (request, response, next) => {
      try {
        const input = parseInput(duplicateCheckSchema, request.body);
        sendData(response, 200, await checkLeadDuplicates(store, request.tenant!.tenantId, input));
      } catch (error) {
        next(error);
      }
    },
  );

  router.post('/', requirePermission(PERMISSIONS.leadsCreate), async (request, response, next) => {
    try {
      const input = parseInput(leadBodySchema, request.body);
      const result = await createLead(store, request.tenant!.tenantId, request.auth!.user.id, input, metaOf(request));
      sendData(response, 201, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      const query = parseInput(leadListSchema, request.query);
      sendData(response, 200, await listLeads(store, request.tenant!.tenantId, query));
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/history', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      const history = await getLeadHistory(store, request.tenant!.tenantId, routeId(request.params.id, 'lead id'));
      sendData(response, 200, history);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/follow-ups', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      sendData(response, 200, await listLeadFollowUps(store, request.tenant!.tenantId, routeId(request.params.id, 'lead id')));
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/follow-ups', requirePermission(PERMISSIONS.leadsUpdate), async (request, response, next) => {
    try {
      const input = parseInput(followUpBodySchema, request.body);
      const result = await logFollowUp(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'lead id'),
        input,
        metaOf(request),
      );
      sendData(response, 201, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/documents/:documentId', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      const file = await downloadLeadDocument(
        store,
        request.tenant!.tenantId,
        routeId(request.params.id, 'lead id'),
        routeId(request.params.documentId, 'document id'),
      );
      response.setHeader('Content-Type', file.mimeType);
      response.setHeader('Content-Disposition', contentDisposition(file.fileName));
      response.status(200).send(file.bytes);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/documents', requirePermission(PERMISSIONS.leadsUpdate), acceptUpload, async (request, response, next) => {
    try {
      const result = await addLeadDocument(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'lead id'),
        readUpload(request),
        metaOf(request),
      );
      sendData(response, 201, result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id/status', requirePermission(PERMISSIONS.leadsStatus), async (request, response, next) => {
    try {
      const input = parseInput(leadStatusSchema, request.body);
      const result = await changeLeadStatus(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'lead id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id/archive', requirePermission(PERMISSIONS.leadsArchive), async (request, response, next) => {
    try {
      const result = await archiveLead(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'lead id'),
        metaOf(request),
      );
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', requirePermission(PERMISSIONS.leadsRead), async (request, response, next) => {
    try {
      sendData(response, 200, await getLead(store, request.tenant!.tenantId, routeId(request.params.id, 'lead id')));
    } catch (error) {
      next(error);
    }
  });

  router.put('/:id', requirePermission(PERMISSIONS.leadsUpdate), async (request, response, next) => {
    try {
      const input = parseInput(leadBodySchema, request.body);
      const result = await updateLead(
        store,
        request.tenant!.tenantId,
        request.auth!.user.id,
        routeId(request.params.id, 'lead id'),
        input,
        metaOf(request),
      );
      sendData(response, 200, result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
