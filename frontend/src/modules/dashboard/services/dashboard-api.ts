import { dashboardPaths, type DashboardOverview, type DashboardSection } from '@sipl/shared';
import { data } from '@/services/api-data';
import { httpClient } from '@/services/http-client';

export const fetchDashboard = () => data<DashboardOverview>(httpClient.get(dashboardPaths.overview));
export const fetchDashboardSection = (key: string) => data<DashboardSection>(httpClient.get(dashboardPaths.section(key)));
