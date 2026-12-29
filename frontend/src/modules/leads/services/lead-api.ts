import {
  leadPaths,
  type ApiSuccess,
  type LeadDocumentView,
  type LeadDuplicateWarning,
  type LeadFormValues,
  type LeadHistory,
  type LeadListResult,
  type LeadOwnerOption,
  type LeadStatus,
  type LeadSummary,
  type LeadView,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export type LeadDetail = {
  lead: LeadView;
  documents: LeadDocumentView[];
  duplicateWarnings: LeadDuplicateWarning[];
};

export async function fetchLeadSummary(): Promise<LeadSummary> {
  const response = await httpClient.get<ApiSuccess<LeadSummary>>(leadPaths.summary);
  return response.data.data;
}

export async function fetchLeadOwners(): Promise<LeadOwnerOption[]> {
  const response = await httpClient.get<ApiSuccess<{ owners: LeadOwnerOption[] }>>(leadPaths.owners);
  return response.data.data.owners;
}

export async function fetchLeads(params: Record<string, string | number | boolean>): Promise<LeadListResult> {
  const response = await httpClient.get<ApiSuccess<LeadListResult>>(leadPaths.collection, { params });
  return response.data.data;
}

export async function fetchLead(id: string): Promise<LeadDetail> {
  const response = await httpClient.get<ApiSuccess<LeadDetail>>(leadPaths.byId(id));
  return response.data.data;
}

export async function fetchLeadHistory(id: string): Promise<LeadHistory> {
  const response = await httpClient.get<ApiSuccess<LeadHistory>>(leadPaths.history(id));
  return response.data.data;
}

export async function checkLeadDuplicates(input: {
  companyName: string;
  email: string | null;
  mobile: string | null;
  projectName: string;
  excludeLeadId?: string;
}): Promise<LeadDuplicateWarning[]> {
  const response = await httpClient.post<ApiSuccess<{ duplicateWarnings: LeadDuplicateWarning[] }>>(
    leadPaths.duplicateCheck,
    input,
  );
  return response.data.data.duplicateWarnings;
}

export async function createLead(input: LeadFormValues): Promise<{ lead: LeadView; duplicateWarnings: LeadDuplicateWarning[] }> {
  const response = await httpClient.post<ApiSuccess<{ lead: LeadView; duplicateWarnings: LeadDuplicateWarning[] }>>(
    leadPaths.collection,
    input,
  );
  return response.data.data;
}

export async function updateLead(
  id: string,
  input: LeadFormValues,
): Promise<{ lead: LeadView; duplicateWarnings: LeadDuplicateWarning[] }> {
  const response = await httpClient.put<ApiSuccess<{ lead: LeadView; duplicateWarnings: LeadDuplicateWarning[] }>>(
    leadPaths.byId(id),
    input,
  );
  return response.data.data;
}

export async function updateLeadStatus(id: string, status: LeadStatus, remarks: string | null): Promise<LeadView> {
  const response = await httpClient.patch<ApiSuccess<{ lead: LeadView }>>(leadPaths.status(id), { status, remarks });
  return response.data.data.lead;
}

export async function archiveLead(id: string): Promise<LeadView> {
  const response = await httpClient.patch<ApiSuccess<{ lead: LeadView }>>(leadPaths.archive(id));
  return response.data.data.lead;
}

export async function uploadLeadDocument(leadId: string, file: File): Promise<LeadDocumentView> {
  const body = new FormData();
  body.append('file', file);
  const response = await httpClient.post<ApiSuccess<{ document: LeadDocumentView }>>(leadPaths.documents(leadId), body, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data.document;
}

export async function downloadLeadDocument(leadId: string, documentId: string, fileName: string): Promise<void> {
  const response = await httpClient.get<Blob>(leadPaths.document(leadId, documentId), { responseType: 'blob' });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
