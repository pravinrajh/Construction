import {
  procurementPaths,
  type ApiSuccess,
  type OpenLine,
  type Paged,
  type PoApprovalItem,
  type PoCreateInput,
  type PoDetail,
  type PoListItem,
  type PoTemplateInput,
  type PoTemplateList,
  type PoUpdateInput,
  type ProcurementSummary,
  type QuoteInput,
  type ReviewItem,
  type RfqDetail,
  type RfqInput,
  type RfqListItem,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);
type Decision = 'APPROVE' | 'SEND_BACK' | 'REJECT';

export const fetchProcurementSummary = () => data<ProcurementSummary>(httpClient.get(procurementPaths.summary));
export const fetchReviewQueue = (status: 'PENDING' | 'ACCEPTED' = 'PENDING') =>
  data<{ indents: ReviewItem[] }>(httpClient.get(procurementPaths.review, { params: { status } })).then((result) => result.indents);
export const reviewIndent = (id: string, input: { decision: 'ACCEPT' | 'SEND_BACK' | 'REJECT'; remarks: string | null }) =>
  data<{ id: string; code: string }>(httpClient.post(procurementPaths.reviewIndent(id), input));
export const fetchOpenLines = (projectId?: string) =>
  data<{ lines: OpenLine[] }>(httpClient.get(procurementPaths.openLines, { params: projectId ? { projectId } : {} })).then((result) => result.lines);

export const fetchRfqs = (params: Record<string, string | number>) => data<Paged<RfqListItem, 'rfqs'>>(httpClient.get(procurementPaths.rfqs, { params }));
export const fetchRfq = (id: string) => data<RfqDetail>(httpClient.get(procurementPaths.rfq(id)));
export const createRfq = (input: RfqInput) => data<RfqDetail>(httpClient.post(procurementPaths.rfqs, input));
export const recordQuote = (id: string, rowId: string, input: QuoteInput) => data<RfqDetail>(httpClient.put(procurementPaths.rfqQuote(id, rowId), input));
export const awardRfq = (id: string, input: { awards: Array<{ rfqLineId: string; rfqVendorId: string; justification: string | null }>; deliveryDate: string | null }) =>
  data<RfqDetail & { created: Array<{ id: string; code: string }> }>(httpClient.post(procurementPaths.rfqAward(id), input));
export const cancelRfq = (id: string, reason: string) => data<RfqDetail>(httpClient.post(procurementPaths.rfqCancel(id), { reason }));

export const fetchPurchaseOrders = (params: Record<string, string | number>) =>
  data<Paged<PoListItem, 'purchaseOrders'>>(httpClient.get(procurementPaths.pos, { params }));
export const fetchPoQueue = () => data<{ purchaseOrders: PoApprovalItem[] }>(httpClient.get(procurementPaths.poApprovals)).then((result) => result.purchaseOrders);
export const fetchPurchaseOrder = (id: string) => data<PoDetail>(httpClient.get(procurementPaths.po(id)));
export const createPurchaseOrder = (input: PoCreateInput) => data<PoDetail>(httpClient.post(procurementPaths.pos, input));
export const fetchPoTemplates = () => data<PoTemplateList>(httpClient.get(procurementPaths.poTemplates));
export const savePoTemplate = (id: string | null, input: PoTemplateInput) =>
  data<PoTemplateList>(id ? httpClient.put(procurementPaths.poTemplate(id), input) : httpClient.post(procurementPaths.poTemplates, input));
export const deletePoTemplate = (id: string) => data<PoTemplateList>(httpClient.delete(procurementPaths.poTemplate(id)));
export const updatePurchaseOrder = (id: string, input: PoUpdateInput) => data<PoDetail>(httpClient.put(procurementPaths.po(id), input));
export const submitPurchaseOrder = (id: string) => data<PoDetail>(httpClient.post(procurementPaths.poAction(id, 'submit')));
export const decidePurchaseOrder = (id: string, input: { decision: Decision; remarks: string | null }) =>
  data<PoDetail>(httpClient.post(procurementPaths.poAction(id, 'decision'), input));
export const releasePurchaseOrder = (id: string) => data<PoDetail>(httpClient.post(procurementPaths.poAction(id, 'release')));
export const revisePurchaseOrder = (id: string, reason: string) => data<PoDetail>(httpClient.post(procurementPaths.poAction(id, 'revise'), { reason }));
export const cancelPurchaseOrder = (id: string, reason: string) => data<PoDetail>(httpClient.post(procurementPaths.poAction(id, 'cancel'), { reason }));
