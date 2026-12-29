import {
  payrollPaths,
  type MyPayslips,
  type PayAdjustment,
  type PayComponentInput,
  type PayComponents,
  type PayrollRunDetail,
  type PayrollRuns,
  type PayslipDetail,
  type Salaries,
  type SalaryLine,
} from '@sipl/shared';
import { data } from '@/services/api-data';
import { httpClient } from '@/services/http-client';

export const fetchMyPayslips = () => data<MyPayslips>(httpClient.get(payrollPaths.mine));
export const fetchPayslip = (id: string) => data<PayslipDetail>(httpClient.get(payrollPaths.payslip(id)));
export const saveAdjustments = (id: string, adjustments: PayAdjustment[]) => data<PayrollRunDetail>(httpClient.put(payrollPaths.adjustments(id), { adjustments }));

export const fetchComponents = () => data<PayComponents>(httpClient.get(payrollPaths.components));
export const saveComponent = (id: string | null, input: PayComponentInput) => data<PayComponents>(id ? httpClient.put(payrollPaths.component(id), input) : httpClient.post(payrollPaths.components, input));
export const fetchSalaries = () => data<Salaries>(httpClient.get(payrollPaths.salaries));
export const saveSalary = (employeeId: string, input: { month: string; lines: SalaryLine[] }) => data<Salaries>(httpClient.put(payrollPaths.salary(employeeId), input));

export const fetchRuns = () => data<PayrollRuns>(httpClient.get(payrollPaths.runs));
export const createRun = (month: string) => data<PayrollRunDetail>(httpClient.post(payrollPaths.runs, { month }));
export const fetchRun = (id: string) => data<PayrollRunDetail>(httpClient.get(payrollPaths.run(id)));
export const discardRun = (id: string) => httpClient.delete(payrollPaths.run(id));
export const recalculateRun = (id: string) => data<PayrollRunDetail>(httpClient.post(payrollPaths.runAction(id, 'recalculate')));
export const submitRun = (id: string) => data<PayrollRunDetail>(httpClient.post(payrollPaths.runAction(id, 'submit')));
export const decideRun = (id: string, input: { decision: 'APPROVE' | 'SEND_BACK'; remarks: string | null }) => data<PayrollRunDetail>(httpClient.post(payrollPaths.runAction(id, 'decision'), input));
