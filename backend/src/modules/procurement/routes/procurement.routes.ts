import { Router, type Request } from 'express';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { procurementActorOf } from '../../../shared/utils/access.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  cancelPurchaseOrder,
  decidePurchaseOrder,
  getPurchaseOrder,
  listPurchaseOrders,
  poApprovalQueue,
  procurementSummary,
  releasePurchaseOrder,
  revisePurchaseOrder,
  submitPurchaseOrder,
  updatePurchaseOrder,
} from '../services/po.service.js';
import { createPurchaseOrder, deletePoTemplate, listPoTemplates, savePoTemplate } from '../services/po-create.service.js';
import { awardRfq, cancelRfq, createRfq, getRfq, listRfqs, openLines, recordQuote, reviewIndent, reviewQueue } from '../services/rfq.service.js';
import {
  awardSchema,
  openLinesSchema,
  poCreateSchema,
  poDecisionSchema,
  poListSchema,
  poTemplateSchema,
  poUpdateSchema,
  quoteSchema,
  reasonSchema,
  reviewListSchema,
  reviewSchema,
  rfqListSchema,
  rfqSchema,
} from '../validators/procurement.schema.js';

/** Procurement review, RFQs, comparison and purchase orders. Mounted at /v1/procurement. */
export function createProcurementRouter(store: DataStore): Router {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  const tenantOf = (request: Request) => request.tenant!.tenantId;
  const id = (request: Request, label = 'id') => routeId(request.params.id, label);

  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await procurementSummary(store, tenantOf(request), procurementActorOf(request)));
  }));

  // Review of approved indents
  router.get('/review', handle(async (request, response) => {
    const { status } = parseInput(reviewListSchema, request.query);
    sendData(response, 200, await reviewQueue(store, tenantOf(request), procurementActorOf(request), status));
  }));
  router.post('/review/:id', handle(async (request, response) => {
    const input = parseInput(reviewSchema, request.body);
    sendData(response, 200, await reviewIndent(store, tenantOf(request), procurementActorOf(request), id(request, 'indent id'), input, metaOf(request)));
  }));
  router.get('/open-lines', handle(async (request, response) => {
    const { projectId } = parseInput(openLinesSchema, request.query);
    sendData(response, 200, await openLines(store, tenantOf(request), procurementActorOf(request), projectId));
  }));

  // RFQs
  router.get('/rfqs', handle(async (request, response) => {
    sendData(response, 200, await listRfqs(store, tenantOf(request), procurementActorOf(request), parseInput(rfqListSchema, request.query)));
  }));
  router.post('/rfqs', handle(async (request, response) => {
    const input = parseInput(rfqSchema, request.body);
    sendData(response, 201, await createRfq(store, tenantOf(request), procurementActorOf(request), input, metaOf(request)));
  }));
  router.get('/rfqs/:id', handle(async (request, response) => {
    sendData(response, 200, await getRfq(store, tenantOf(request), procurementActorOf(request), id(request, 'RFQ id')));
  }));
  router.put('/rfqs/:id/vendors/:vendorRowId/quote', handle(async (request, response) => {
    const input = parseInput(quoteSchema, request.body);
    const vendorRowId = routeId(request.params.vendorRowId, 'RFQ vendor id');
    sendData(response, 200, await recordQuote(store, tenantOf(request), procurementActorOf(request), id(request, 'RFQ id'), vendorRowId, input, metaOf(request)));
  }));
  router.post('/rfqs/:id/award', handle(async (request, response) => {
    const input = parseInput(awardSchema, request.body);
    sendData(response, 200, await awardRfq(store, tenantOf(request), procurementActorOf(request), id(request, 'RFQ id'), input, metaOf(request)));
  }));
  router.post('/rfqs/:id/cancel', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelRfq(store, tenantOf(request), procurementActorOf(request), id(request, 'RFQ id'), input.reason, metaOf(request)));
  }));

  // Purchase orders
  router.get('/purchase-orders/approvals', handle(async (request, response) => {
    sendData(response, 200, await poApprovalQueue(store, tenantOf(request), procurementActorOf(request)));
  }));
  router.get('/purchase-orders', handle(async (request, response) => {
    sendData(response, 200, await listPurchaseOrders(store, tenantOf(request), procurementActorOf(request), parseInput(poListSchema, request.query)));
  }));
  router.post('/purchase-orders', handle(async (request, response) => {
    sendData(response, 201, await createPurchaseOrder(store, tenantOf(request), procurementActorOf(request), parseInput(poCreateSchema, request.body), metaOf(request)));
  }));
  router.get('/po-templates', handle(async (request, response) => {
    sendData(response, 200, await listPoTemplates(store, tenantOf(request), procurementActorOf(request)));
  }));
  router.post('/po-templates', handle(async (request, response) => {
    sendData(response, 201, await savePoTemplate(store, tenantOf(request), procurementActorOf(request), null, parseInput(poTemplateSchema, request.body), metaOf(request)));
  }));
  router.put('/po-templates/:id', handle(async (request, response) => {
    sendData(response, 200, await savePoTemplate(store, tenantOf(request), procurementActorOf(request), id(request, 'template id'), parseInput(poTemplateSchema, request.body), metaOf(request)));
  }));
  router.delete('/po-templates/:id', handle(async (request, response) => {
    sendData(response, 200, await deletePoTemplate(store, tenantOf(request), procurementActorOf(request), id(request, 'template id'), metaOf(request)));
  }));
  router.get('/purchase-orders/:id', handle(async (request, response) => {
    sendData(response, 200, await getPurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id')));
  }));
  router.put('/purchase-orders/:id', handle(async (request, response) => {
    const input = parseInput(poUpdateSchema, request.body);
    sendData(response, 200, await updatePurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), input, metaOf(request)));
  }));
  router.post('/purchase-orders/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitPurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), metaOf(request)));
  }));
  router.post('/purchase-orders/:id/decision', handle(async (request, response) => {
    const input = parseInput(poDecisionSchema, request.body);
    sendData(response, 200, await decidePurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), input, metaOf(request)));
  }));
  router.post('/purchase-orders/:id/release', handle(async (request, response) => {
    sendData(response, 200, await releasePurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), metaOf(request)));
  }));
  router.post('/purchase-orders/:id/revise', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await revisePurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), input.reason, metaOf(request)));
  }));
  router.post('/purchase-orders/:id/cancel', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelPurchaseOrder(store, tenantOf(request), procurementActorOf(request), id(request, 'purchase order id'), input.reason, metaOf(request)));
  }));
  return router;
}
