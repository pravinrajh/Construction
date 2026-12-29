import {
  tenderPaths,
  type ApiSuccess,
  type Paged,
  type QuotationFormValues,
  type QuotationView,
  type TenderDetail,
  type TenderFormValues,
  type TenderOutcomeValues,
  type TenderSummary,
  type TenderUpdateValues,
  type TenderView,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export async function fetchTenders(params: Record<string, string | number>): Promise<Paged<TenderView, 'tenders'>> {
  const response = await httpClient.get<ApiSuccess<Paged<TenderView, 'tenders'>>>(tenderPaths.collection, { params });
  return response.data.data;
}

export async function fetchTenderSummary(): Promise<TenderSummary> {
  const response = await httpClient.get<ApiSuccess<TenderSummary>>(tenderPaths.summary);
  return response.data.data;
}

export async function fetchTender(id: string): Promise<TenderDetail> {
  const response = await httpClient.get<ApiSuccess<TenderDetail>>(tenderPaths.byId(id));
  return response.data.data;
}

export async function createTender(input: TenderFormValues & { opportunityId: string }): Promise<TenderView> {
  const response = await httpClient.post<ApiSuccess<{ tender: TenderView }>>(tenderPaths.collection, input);
  return response.data.data.tender;
}

export async function updateTender(id: string, input: TenderUpdateValues): Promise<TenderView> {
  const response = await httpClient.put<ApiSuccess<{ tender: TenderView }>>(tenderPaths.byId(id), input);
  return response.data.data.tender;
}

export async function recordTenderOutcome(id: string, input: TenderOutcomeValues): Promise<{ tender: TenderView; eligibleForProject: boolean }> {
  const response = await httpClient.patch<ApiSuccess<{ tender: TenderView; eligibleForProject: boolean }>>(tenderPaths.outcome(id), input);
  return response.data.data;
}

export async function createQuotation(tenderId: string, input: QuotationFormValues): Promise<QuotationView> {
  const response = await httpClient.post<ApiSuccess<{ quotation: QuotationView }>>(tenderPaths.quotations(tenderId), input);
  return response.data.data.quotation;
}

export async function updateQuotation(tenderId: string, id: string, input: QuotationFormValues): Promise<QuotationView> {
  const response = await httpClient.put<ApiSuccess<{ quotation: QuotationView }>>(tenderPaths.quotation(tenderId, id), input);
  return response.data.data.quotation;
}

export async function submitQuotation(tenderId: string, id: string): Promise<QuotationView> {
  const response = await httpClient.post<ApiSuccess<{ quotation: QuotationView }>>(tenderPaths.submitQuotation(tenderId, id));
  return response.data.data.quotation;
}
