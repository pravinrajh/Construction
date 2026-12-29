import { Router, type Request } from 'express';
import { receiptsActorOf } from '../../../shared/utils/access.js';
import { createRequireAuth } from '../../../middleware/auth/index.js';
import { createRequireTenant } from '../../../middleware/tenant/index.js';
import { parseInput } from '../../../middleware/validation/index.js';
import { sendData } from '../../../shared/responses/index.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { handle, metaOf, routeId } from '../../../shared/utils/http.js';
import {
  cancelGrn,
  createGrn,
  decideGrn,
  expectedDeliveries,
  getGrn,
  listGrns,
  materialStatus,
  poReceipts,
  storesSummary,
  submitGrn,
  updateGrn,
  updateGrnReturn,
} from '../services/grn.service.js';
import {
  billable,
  cancelInvoice,
  createInvoice,
  decideInvoiceException,
  getInvoice,
  holdInvoice,
  listInvoices,
  rejectInvoice,
  releaseInvoiceHold,
  submitInvoice,
  updateInvoice,
  verifyInvoice,
} from '../services/invoice.service.js';
import { accountsSummary, cancelPayment, decidePayment, listPayments, markPaymentPaid, projectCosts, requestPayment } from '../services/payment.service.js';
import { pendingInvoices, poTracker } from '../services/po-tracker.service.js';
import type { ReceiptsActor } from '../services/receipts-shared.js';
import {
  billableSchema,
  grnDecisionSchema,
  grnListSchema,
  grnReturnSchema,
  grnSchema,
  grnUpdateSchema,
  invoiceExceptionSchema,
  invoiceListSchema,
  invoiceSchema,
  invoiceUpdateSchema,
  invoiceVerifySchema,
  materialStatusSchema,
  paymentDecisionSchema,
  paymentListSchema,
  paymentPaidSchema,
  paymentSchema,
  reasonSchema,
} from '../validators/receipts.schema.js';

const actorOf: (request: Request) => ReceiptsActor = receiptsActorOf;

function base(store: DataStore) {
  const router = Router();
  router.use(createRequireAuth(store), createRequireTenant(store));
  return router;
}

const tenantOf = (request: Request) => request.tenant!.tenantId;
const id = (request: Request, label: string) => routeId(request.params.id, label);

/** Deliveries and goods received notes. Mounted at /v1/stores. */
export function createStoresRouter(store: DataStore): Router {
  const router = base(store);
  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await storesSummary(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/expected-deliveries', handle(async (request, response) => {
    sendData(response, 200, await expectedDeliveries(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/po-tracker', handle(async (request, response) => {
    sendData(response, 200, await poTracker(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/material-status', handle(async (request, response) => {
    const { projectId } = parseInput(materialStatusSchema, request.query);
    sendData(response, 200, await materialStatus(store, tenantOf(request), actorOf(request), projectId));
  }));
  router.get('/purchase-orders/:id', handle(async (request, response) => {
    sendData(response, 200, await poReceipts(store, tenantOf(request), actorOf(request), id(request, 'purchase order id')));
  }));
  router.get('/grns', handle(async (request, response) => {
    sendData(response, 200, await listGrns(store, tenantOf(request), actorOf(request), parseInput(grnListSchema, request.query)));
  }));
  router.post('/grns', handle(async (request, response) => {
    sendData(response, 201, await createGrn(store, tenantOf(request), actorOf(request), parseInput(grnSchema, request.body), metaOf(request)));
  }));
  router.get('/grns/:id', handle(async (request, response) => {
    sendData(response, 200, await getGrn(store, tenantOf(request), actorOf(request), id(request, 'GRN id')));
  }));
  router.put('/grns/:id', handle(async (request, response) => {
    const input = parseInput(grnUpdateSchema, request.body);
    sendData(response, 200, await updateGrn(store, tenantOf(request), actorOf(request), id(request, 'GRN id'), input, metaOf(request)));
  }));
  router.post('/grns/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitGrn(store, tenantOf(request), actorOf(request), id(request, 'GRN id'), metaOf(request)));
  }));
  router.post('/grns/:id/decision', handle(async (request, response) => {
    const input = parseInput(grnDecisionSchema, request.body);
    sendData(response, 200, await decideGrn(store, tenantOf(request), actorOf(request), id(request, 'GRN id'), input, metaOf(request)));
  }));
  router.post('/grns/:id/return', handle(async (request, response) => {
    const input = parseInput(grnReturnSchema, request.body);
    sendData(response, 200, await updateGrnReturn(store, tenantOf(request), actorOf(request), id(request, 'GRN id'), input, metaOf(request)));
  }));
  router.post('/grns/:id/cancel', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelGrn(store, tenantOf(request), actorOf(request), id(request, 'GRN id'), input.reason, metaOf(request)));
  }));
  return router;
}

/** Supplier invoices, matching and payment releases. Mounted at /v1/accounts. */
export function createAccountsRouter(store: DataStore): Router {
  const router = base(store);
  router.get('/summary', handle(async (request, response) => {
    sendData(response, 200, await accountsSummary(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/project-costs', handle(async (request, response) => {
    sendData(response, 200, await projectCosts(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/pending-invoices', handle(async (request, response) => {
    sendData(response, 200, await pendingInvoices(store, tenantOf(request), actorOf(request)));
  }));
  router.get('/billable', handle(async (request, response) => {
    const { poId } = parseInput(billableSchema, request.query);
    sendData(response, 200, await billable(store, tenantOf(request), actorOf(request), poId));
  }));

  router.get('/invoices', handle(async (request, response) => {
    sendData(response, 200, await listInvoices(store, tenantOf(request), actorOf(request), parseInput(invoiceListSchema, request.query)));
  }));
  router.post('/invoices', handle(async (request, response) => {
    sendData(response, 201, await createInvoice(store, tenantOf(request), actorOf(request), parseInput(invoiceSchema, request.body), metaOf(request)));
  }));
  router.get('/invoices/:id', handle(async (request, response) => {
    sendData(response, 200, await getInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id')));
  }));
  router.put('/invoices/:id', handle(async (request, response) => {
    const input = parseInput(invoiceUpdateSchema, request.body);
    sendData(response, 200, await updateInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input, metaOf(request)));
  }));
  router.post('/invoices/:id/submit', handle(async (request, response) => {
    sendData(response, 200, await submitInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), metaOf(request)));
  }));
  router.post('/invoices/:id/exception', handle(async (request, response) => {
    const input = parseInput(invoiceExceptionSchema, request.body);
    sendData(response, 200, await decideInvoiceException(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input, metaOf(request)));
  }));
  router.post('/invoices/:id/hold', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await holdInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input.reason, metaOf(request)));
  }));
  router.post('/invoices/:id/release-hold', handle(async (request, response) => {
    sendData(response, 200, await releaseInvoiceHold(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), metaOf(request)));
  }));
  router.post('/invoices/:id/verify', handle(async (request, response) => {
    const input = parseInput(invoiceVerifySchema, request.body);
    sendData(response, 200, await verifyInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input, metaOf(request)));
  }));
  router.post('/invoices/:id/reject', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await rejectInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input.reason, metaOf(request)));
  }));
  router.post('/invoices/:id/cancel', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelInvoice(store, tenantOf(request), actorOf(request), id(request, 'invoice id'), input.reason, metaOf(request)));
  }));

  router.get('/payments', handle(async (request, response) => {
    sendData(response, 200, await listPayments(store, tenantOf(request), actorOf(request), parseInput(paymentListSchema, request.query)));
  }));
  router.post('/payments', handle(async (request, response) => {
    sendData(response, 201, await requestPayment(store, tenantOf(request), actorOf(request), parseInput(paymentSchema, request.body), metaOf(request)));
  }));
  router.post('/payments/:id/decision', handle(async (request, response) => {
    const input = parseInput(paymentDecisionSchema, request.body);
    sendData(response, 200, await decidePayment(store, tenantOf(request), actorOf(request), id(request, 'payment id'), input, metaOf(request)));
  }));
  router.post('/payments/:id/paid', handle(async (request, response) => {
    const input = parseInput(paymentPaidSchema, request.body);
    sendData(response, 200, await markPaymentPaid(store, tenantOf(request), actorOf(request), id(request, 'payment id'), input, metaOf(request)));
  }));
  router.post('/payments/:id/cancel', handle(async (request, response) => {
    const input = parseInput(reasonSchema, request.body);
    sendData(response, 200, await cancelPayment(store, tenantOf(request), actorOf(request), id(request, 'payment id'), input.reason, metaOf(request)));
  }));
  return router;
}
