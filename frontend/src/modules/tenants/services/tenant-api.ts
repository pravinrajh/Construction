import type { CompanyMembership, SessionPayload, TenantSummary } from '@/modules/auth/types/auth';
import { invitationPaths, tenantPaths, type ApiSuccess } from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export type CreateCompanyInput = {
  name: string;
  email: string;
  phone: string;
  address: { line1: string; city: string; country: string };
  registrationNumber: string;
};

export async function createCompany(input: CreateCompanyInput): Promise<SessionPayload & { tenant: TenantSummary }> {
  const response = await httpClient.post<ApiSuccess<SessionPayload & { tenant: TenantSummary }>>(tenantPaths.collection, input);
  return response.data.data;
}

export async function switchCompany(tenantId: string): Promise<SessionPayload> {
  const response = await httpClient.post<ApiSuccess<SessionPayload>>(tenantPaths.switch, { tenantId });
  return response.data.data;
}

export async function listCompanies(): Promise<CompanyMembership[]> {
  const response = await httpClient.get<ApiSuccess<{ companies: CompanyMembership[] }>>(tenantPaths.myCompanies);
  return response.data.data.companies;
}

export async function previewInvitation(token: string): Promise<{ companyName: string; email: string; roleCode: string; status: string }> {
  const response = await httpClient.get<
    ApiSuccess<{ invitation: { tenantName: string; email: string; roleCode: string; status: string } }>
  >(invitationPaths.byToken(token));
  const invitation = response.data.data.invitation;
  return {
    companyName: invitation.tenantName,
    email: invitation.email,
    roleCode: invitation.roleCode,
    status: invitation.status,
  };
}

export async function respondToInvitation(token: string, decision: 'accept' | 'reject'): Promise<void> {
  await httpClient.post(decision === 'accept' ? invitationPaths.accept : invitationPaths.reject, { token });
}
