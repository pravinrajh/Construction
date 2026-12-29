import {
  boqPaths,
  type ApiSuccess,
  type BoqNewLineInput,
  type BoqOverview,
  type BoqSourceLines,
  type BoqVersionDetail,
} from '@sipl/shared';
import { httpClient } from '@/services/http-client';

const data = <T,>(promise: Promise<{ data: ApiSuccess<T> }>) => promise.then((response) => response.data.data);

export const fetchBoq = (projectId: string) => data<BoqOverview>(httpClient.get(boqPaths.overview(projectId)));
export const fetchBoqSource = (projectId: string) => data<BoqSourceLines>(httpClient.get(boqPaths.sourceLines(projectId)));
export const fetchBoqVersion = (projectId: string, versionId: string) => data<BoqVersionDetail>(httpClient.get(boqPaths.version(projectId, versionId)));
export const createBoqVersion = (
  projectId: string,
  input: { reason: string | null; effectiveDate: string | null; lines: BoqNewLineInput[] },
) => data<BoqVersionDetail>(httpClient.post(boqPaths.versions(projectId), input));
export const updateBoqVersion = (projectId: string, versionId: string, input: { reason: string; effectiveDate: string }) =>
  data<BoqVersionDetail>(httpClient.put(boqPaths.version(projectId, versionId), input));
export const addBoqLine = (projectId: string, versionId: string, input: BoqNewLineInput) =>
  data<BoqVersionDetail>(httpClient.post(boqPaths.lines(projectId, versionId), input));
export const updateBoqLine = (
  projectId: string,
  versionId: string,
  itemId: string,
  input: { description: string; specification: string | null; quantity: string; rate: string; remarks: string | null },
) => data<BoqVersionDetail>(httpClient.put(boqPaths.line(projectId, versionId, itemId), input));
export const removeBoqLine = (projectId: string, versionId: string, itemId: string) =>
  data<BoqVersionDetail>(httpClient.delete(boqPaths.line(projectId, versionId, itemId)));
export const submitBoqVersion = (projectId: string, versionId: string) => data<BoqVersionDetail>(httpClient.post(boqPaths.submit(projectId, versionId)));
export const decideBoqVersion = (projectId: string, versionId: string, input: { decision: 'APPROVE' | 'SEND_BACK'; remarks: string | null }) =>
  data<BoqVersionDetail>(httpClient.post(boqPaths.decision(projectId, versionId), input));
