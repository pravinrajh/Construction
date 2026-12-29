import {
  indentPaths,
  type ApiSuccess,
  type IndentApprovalItem,
  type IndentDetail,
  type IndentInput,
  type IndentListItem,
  type IndentOptions,
  type IndentSummary,
  type Paged,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);

export const fetchIndents = (params: Record<string, string | number>) =>
  data<Paged<IndentListItem, 'indents'>>(httpClient.get(indentPaths.collection, { params }));
export const fetchIndentSummary = () => data<IndentSummary>(httpClient.get(indentPaths.summary));
export const fetchIndentQueue = () => data<{ indents: IndentApprovalItem[] }>(httpClient.get(indentPaths.approvals)).then((result) => result.indents);
export const fetchIndentOptions = (projectId: string) => data<IndentOptions>(httpClient.get(indentPaths.options, { params: { projectId } }));
export const fetchIndent = (id: string) => data<IndentDetail>(httpClient.get(indentPaths.byId(id)));
export const createIndent = (input: IndentInput) => data<IndentDetail>(httpClient.post(indentPaths.collection, input));
export const updateIndent = (id: string, input: Omit<IndentInput, 'projectId'>) => data<IndentDetail>(httpClient.put(indentPaths.byId(id), input));
export const submitIndent = (id: string) => data<IndentDetail>(httpClient.post(indentPaths.submit(id)));
export const decideIndent = (id: string, input: { decision: 'APPROVE' | 'SEND_BACK' | 'REJECT'; remarks: string | null }) =>
  data<IndentDetail>(httpClient.post(indentPaths.decision(id), input));
export const cancelIndent = (id: string, reason: string) => data<IndentDetail>(httpClient.post(indentPaths.cancel(id), { reason }));
