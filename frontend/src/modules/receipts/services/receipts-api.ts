import {
  accountsPaths,
  storesPaths,
  type AccountsSummary,
  type ApiSuccess,
  type Billable,
  type ExpectedDelivery,
  type GrnDetail,
  type GrnInput,
  type GrnListItem,
  type InvoiceDetail,
  type InvoiceInput,
  type InvoiceListItem,
  type MaterialStatus,
  type Paged,
  type PaymentListItem,
  type PaymentMode,
  type PendingInvoices,
  type PoReceipts,
  type PoTracker,
  type ProjectCosts,
  type ReturnStatus,
  type StoresSummary,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);
type Params = Record<string, string | number>;

// ---------- stores ----------
export const fetchStoresSummary = () => data<StoresSummary>(httpClient.get(storesPaths.summary));
export const fetchExpectedDeliveries = () =>
  data<{ deliveries: ExpectedDelivery[]; canReceive: boolean }>(httpClient.get(storesPaths.expected));
export const fetchPoTracker = () => data<PoTracker>(httpClient.get(storesPaths.poTracker));
export const fetchMaterialStatus = (projectId: string) => data<MaterialStatus>(httpClient.get(storesPaths.materialStatus, { params: { projectId } }));
export const fetchPoReceipts = (poId: string) => data<PoReceipts>(httpClient.get(storesPaths.poReceipts(poId)));
export const fetchGrns = (params: Params) => data<Paged<GrnListItem, 'grns'>>(httpClient.get(storesPaths.grns, { params }));
export const fetchGrn = (id: string) => data<GrnDetail>(httpClient.get(storesPaths.grn(id)));
export const createGrn = (input: GrnInput) => data<GrnDetail>(httpClient.post(storesPaths.grns, input));
export const updateGrn = (id: string, input: Omit<GrnInput, 'poId'>) => data<GrnDetail>(httpClient.put(storesPaths.grn(id), input));
export const submitGrn = (id: string) => data<GrnDetail>(httpClient.post(storesPaths.grnAction(id, 'submit')));
export const decideGrn = (id: string, input: { decision: 'APPROVE' | 'REJECT'; remarks: string | null }) =>
  data<GrnDetail>(httpClient.post(storesPaths.grnAction(id, 'decision'), input));
export const updateGrnReturn = (id: string, input: { returnStatus: ReturnStatus; remarks: string }) =>
  data<GrnDetail>(httpClient.post(storesPaths.grnAction(id, 'return'), input));
export const cancelGrn = (id: string, reason: string) => data<GrnDetail>(httpClient.post(storesPaths.grnAction(id, 'cancel'), { reason }));

// ---------- accounts ----------
export const fetchAccountsSummary = () => data<AccountsSummary>(httpClient.get(accountsPaths.summary));
export const fetchProjectCosts = () => data<ProjectCosts>(httpClient.get(accountsPaths.projectCosts));
export const fetchPendingInvoices = () => data<PendingInvoices>(httpClient.get(accountsPaths.pendingInvoices));
export const fetchBillable = (poId: string) => data<Billable>(httpClient.get(accountsPaths.billable, { params: { poId } }));
export const fetchInvoices = (params: Params) => data<Paged<InvoiceListItem, 'invoices'>>(httpClient.get(accountsPaths.invoices, { params }));
export const fetchInvoice = (id: string) => data<InvoiceDetail>(httpClient.get(accountsPaths.invoice(id)));
export const createInvoice = (input: InvoiceInput) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoices, input));
export const updateInvoice = (id: string, input: Omit<InvoiceInput, 'poId'>) => data<InvoiceDetail>(httpClient.put(accountsPaths.invoice(id), input));
export const submitInvoice = (id: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'submit')));
export const decideInvoiceException = (id: string, input: { decision: 'APPROVE' | 'REJECT'; remarks: string | null }) =>
  data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'exception'), input));
export const holdInvoice = (id: string, reason: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'hold'), { reason }));
export const releaseInvoiceHold = (id: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'release-hold')));
export const verifyInvoice = (id: string, input: { accountCode: string; remarks: string | null }) =>
  data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'verify'), input));
export const rejectInvoice = (id: string, reason: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'reject'), { reason }));
export const cancelInvoice = (id: string, reason: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.invoiceAction(id, 'cancel'), { reason }));

export const fetchPayments = (params: Params) => data<Paged<PaymentListItem, 'payments'>>(httpClient.get(accountsPaths.payments, { params }));
export const requestPayment = (input: { invoiceId: string; amount: string; mode: PaymentMode; plannedDate: string; bankAccount: string | null; remarks: string | null }) =>
  data<InvoiceDetail>(httpClient.post(accountsPaths.payments, input));
export const decidePayment = (id: string, input: { decision: 'APPROVE' | 'REJECT'; remarks: string | null }) =>
  data<InvoiceDetail>(httpClient.post(accountsPaths.paymentAction(id, 'decision'), input));
export const markPaymentPaid = (id: string, input: { paidDate: string; mode: PaymentMode; reference: string; bankAccount: string | null }) =>
  data<InvoiceDetail>(httpClient.post(accountsPaths.paymentAction(id, 'paid'), input));
export const cancelPayment = (id: string, reason: string) => data<InvoiceDetail>(httpClient.post(accountsPaths.paymentAction(id, 'cancel'), { reason }));
