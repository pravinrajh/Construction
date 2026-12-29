import { settingsPaths, tenantPaths, type ApiSuccess, type AuditPage, type CompanyRules, type MembersView, type RoleInput, type RolesView, type TenantSummary } from '@sipl/shared';
import type { AxiosResponse } from 'axios';
import { httpClient } from '@/services/http-client';

const data = async <T>(request: Promise<AxiosResponse<ApiSuccess<T>>>): Promise<T> => (await request).data.data;

export type CompanyProfileInput = {
  name: string;
  email?: string;
  phone?: string;
  registrationNumber?: string;
  address: { line1: string; line2: string; city: string; state: string; postalCode: string; country: string };
};

export const saveCompany = async (id: string, input: CompanyProfileInput) => (await data<{ tenant: TenantSummary }>(httpClient.put(tenantPaths.byId(id), input))).tenant;
export const inviteMember = (tenantId: string, input: { email: string; roleCode: string }) =>
  data<{ email: string; invitePath: string }>(httpClient.post(tenantPaths.invitations(tenantId), input));

export const fetchRules = () => data<CompanyRules>(httpClient.get(settingsPaths.rules));
export const saveRules = (values: Record<string, string>) => data<CompanyRules>(httpClient.put(settingsPaths.rules, { values }));
export const fetchRoles = () => data<RolesView>(httpClient.get(settingsPaths.roles));
export const createRole = (input: RoleInput) => data<RolesView>(httpClient.post(settingsPaths.roles, input));
export const updateRole = (id: string, input: RoleInput) => data<RolesView>(httpClient.put(settingsPaths.role(id), input));
export const deleteRole = (id: string) => data<RolesView>(httpClient.delete(settingsPaths.role(id)));
export const fetchMembers = () => data<MembersView>(httpClient.get(settingsPaths.members));
export const setMemberRoles = (id: string, roleIds: string[]) => data<MembersView>(httpClient.put(settingsPaths.memberRoles(id), { roleIds }));
export const setMemberStatus = (id: string, status: 'ACTIVE' | 'SUSPENDED') => data<MembersView>(httpClient.put(settingsPaths.memberStatus(id), { status }));
export const fetchAudit = (params: Record<string, string | number>) => data<AuditPage>(httpClient.get(settingsPaths.audit, { params }));
