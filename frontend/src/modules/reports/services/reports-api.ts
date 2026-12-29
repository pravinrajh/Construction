import { reportPaths, type ApiSuccess, type ReportCatalog, type ReportResult } from '@sipl/shared';
import { httpClient } from '@/services/http-client';

export type ReportFilters = { from?: string; to?: string; projectId?: string };

export const fetchReportCatalog = async () => (await httpClient.get<ApiSuccess<ReportCatalog>>(reportPaths.catalog)).data.data;
export const fetchReport = async (key: string, params: ReportFilters) => (await httpClient.get<ApiSuccess<ReportResult>>(reportPaths.report(key), { params })).data.data;
