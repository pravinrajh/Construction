import { followUpPaths, type ApiSuccess, type FollowUpFormValues, type FollowUpQueue, type FollowUpView } from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export async function fetchLeadFollowUps(leadId: string): Promise<{ followUps: FollowUpView[]; nextFollowUpDate: string | null }> {
  const response = await httpClient.get<ApiSuccess<{ followUps: FollowUpView[]; nextFollowUpDate: string | null }>>(
    followUpPaths.forLead(leadId),
  );
  return response.data.data;
}

export async function logFollowUp(leadId: string, input: FollowUpFormValues): Promise<FollowUpView> {
  const response = await httpClient.post<ApiSuccess<{ followUp: FollowUpView }>>(followUpPaths.forLead(leadId), input);
  return response.data.data.followUp;
}

export async function fetchFollowUpQueue(params: { scope: string; ownerUserId?: string }): Promise<FollowUpQueue> {
  const response = await httpClient.get<ApiSuccess<FollowUpQueue>>(followUpPaths.queue, { params });
  return response.data.data;
}
