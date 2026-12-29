import {
  opportunityPaths,
  type ApiSuccess,
  type OpportunityDetail,
  type OpportunityStage,
  type OpportunitySummary,
  type OpportunityView,
  type Paged,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export type OpportunityInput = {
  title: string | null;
  estimatedValue: string | null;
  probability: number;
  expectedClosureDate: string | null;
  competition: string | null;
  notes: string | null;
  ownerUserId: string | null;
};

export async function fetchOpportunities(params: Record<string, string | number>): Promise<Paged<OpportunityView, 'opportunities'>> {
  const response = await httpClient.get<ApiSuccess<Paged<OpportunityView, 'opportunities'>>>(opportunityPaths.collection, { params });
  return response.data.data;
}

export async function fetchOpportunitySummary(): Promise<OpportunitySummary> {
  const response = await httpClient.get<ApiSuccess<OpportunitySummary>>(opportunityPaths.summary);
  return response.data.data;
}

export async function fetchOpportunity(id: string): Promise<OpportunityDetail> {
  const response = await httpClient.get<ApiSuccess<OpportunityDetail>>(opportunityPaths.byId(id));
  return response.data.data;
}

export async function createOpportunity(input: OpportunityInput & { leadId: string }): Promise<OpportunityView> {
  const response = await httpClient.post<ApiSuccess<{ opportunity: OpportunityView }>>(opportunityPaths.collection, input);
  return response.data.data.opportunity;
}

export async function updateOpportunity(id: string, input: OpportunityInput & { title: string; ownerUserId: string }): Promise<OpportunityView> {
  const response = await httpClient.put<ApiSuccess<{ opportunity: OpportunityView }>>(opportunityPaths.byId(id), input);
  return response.data.data.opportunity;
}

export async function changeOpportunityStage(
  id: string,
  input: { stage: OpportunityStage; lossReason: string | null; closureNotes: string | null },
): Promise<OpportunityView> {
  const response = await httpClient.patch<ApiSuccess<{ opportunity: OpportunityView }>>(opportunityPaths.stage(id), input);
  return response.data.data.opportunity;
}
