import type { DataStore } from '../../../shared/types/data-store.js';
import type { EmployeeRecord } from '../../../shared/types/hr.js';
import type { PayComponentKind, PayComponentRecord, SalaryStructureRecord } from '../../../shared/types/office.js';
import { compareMoney, percentOf, prorate, subtractMoney, sumMoney } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { datesBetween, dayAttendance, isEmployedOn, isWorkingDay, loadAttendanceInputs, loadCalendar, monthRange } from '../../hr/services/hr-shared.js';

export const PAYROLL_SETTINGS = { basis: 'payroll_day_basis', absent: 'payroll_absent_unpaid', missedOut: 'payroll_missed_out', early: 'payroll_before_month_end' } as const;

export type PayrollBasis = 'CALENDAR_DAYS' | 'WORKING_DAYS' | 'FIXED_30';
export type PayrollRules = {
  /** What one month's pay is divided by to value a day. */
  basis: PayrollBasis;
  absentUnpaid: boolean;
  missedOut: 'PAID' | 'HALF' | 'UNPAID';
  beforeMonthEnd: boolean;
};

/** The BRD leaves payroll policy to be confirmed, so these are starting values a company can change. */
export const DEFAULT_PAYROLL_RULES: PayrollRules = { basis: 'CALENDAR_DAYS', absentUnpaid: true, missedOut: 'PAID', beforeMonthEnd: false };

export async function loadPayrollRules(store: DataStore, tenantId: string): Promise<PayrollRules> {
  const settings = (await store.tenants.findById(tenantId))?.settings ?? {};
  const basis = settings[PAYROLL_SETTINGS.basis];
  const missed = settings[PAYROLL_SETTINGS.missedOut];
  return {
    basis: basis === 'WORKING_DAYS' || basis === 'FIXED_30' ? basis : DEFAULT_PAYROLL_RULES.basis,
    absentUnpaid: settings[PAYROLL_SETTINGS.absent] !== 'false',
    missedOut: missed === 'HALF' || missed === 'UNPAID' ? missed : DEFAULT_PAYROLL_RULES.missedOut,
    beforeMonthEnd: settings[PAYROLL_SETTINGS.early] === 'true',
  };
}

// ---------- attendance to paid days ----------

export type PayDays = {
  totalDays: number;
  paidDays: number;
  unpaidDays: number;
  present: number;
  paidLeave: number;
  unpaidLeave: number;
  absent: number;
  missedOut: number;
  notEmployed: number;
};

/** Paid days for each employee in a month, from reviewed attendance and approved leave. */
export async function payDays(store: DataStore, tenantId: string, employees: readonly EmployeeRecord[], month: string, rules: PayrollRules): Promise<Map<string, PayDays>> {
  const { from, to } = monthRange(month);
  const today = localToday();
  const [calendar, inputs, leaveTypes] = await Promise.all([
    loadCalendar(store, tenantId, from, to),
    loadAttendanceInputs(store, tenantId, employees.map((employee) => employee.id), from, to),
    store.hr.leaveTypes.list(tenantId),
  ]);
  const paidType = new Map(leaveTypes.map((type) => [type.id, type.paid]));
  const dates = datesBetween(from, to);
  const working = rules.basis === 'WORKING_DAYS';
  const totalDays = rules.basis === 'FIXED_30' ? 30 : working ? dates.filter((date) => isWorkingDay(calendar, date)).length : dates.length;

  return new Map(
    employees.map((employee) => {
      const count = { present: 0, paidLeave: 0, unpaidLeave: 0, absent: 0, missedOut: 0, notEmployed: 0 };
      let unpaid = 0;
      for (const date of dates) {
        const workingDay = isWorkingDay(calendar, date);
        if (!isEmployedOn(employee, date)) {
          if (!working || workingDay) {
            count.notEmployed += 1;
          }
          continue;
        }
        const leave = inputs.leaveOf(employee.id, date);
        const day = dayAttendance({ employee, date, today, calendar, punches: inputs.punchesOf(employee.id, date), regularisation: inputs.regularisationOf(employee.id, date), leave });
        const worked = day.status === 'PRESENT' || day.status === 'IN_PROGRESS' || day.status === 'MISSED_OUT';
        if (day.status === 'PRESENT' || day.status === 'IN_PROGRESS') {
          count.present += 1;
        } else if (day.status === 'MISSED_OUT') {
          count.missedOut += 1;
          unpaid += rules.missedOut === 'UNPAID' ? 1 : rules.missedOut === 'HALF' ? 0.5 : 0;
        }
        // Weekly offs and holidays inside a leave are not leave days.
        if (leave && workingDay && (!worked || leave.halfDay)) {
          const share = leave.halfDay ? 0.5 : 1;
          if (paidType.get(leave.leaveTypeId) ?? true) {
            count.paidLeave += share;
          } else {
            count.unpaidLeave += share;
            unpaid += share;
          }
          if (leave.halfDay && !worked && date < today) {
            count.absent += 0.5;
            unpaid += rules.absentUnpaid ? 0.5 : 0;
          }
        } else if (day.status === 'ABSENT') {
          count.absent += 1;
          unpaid += rules.absentUnpaid ? 1 : 0;
        }
      }
      // With a fixed 30-day month, nobody on the roll for no day of the month is paid.
      const everEmployed = dates.some((date) => isEmployedOn(employee, date));
      const paidDays = everEmployed ? Math.max(0, totalDays - count.notEmployed - unpaid) : 0;
      return [employee.id, { totalDays, paidDays, unpaidDays: unpaid, ...count }] as const;
    }),
  );
}

// ---------- pay lines ----------

export type StructureLine = { componentId: string; value: string };
export type PayLine = { code: string; name: string; kind: PayComponentKind; amount: string };
export type Adjustment = { kind: PayComponentKind; label: string; amount: string };

export function linesOf(structure: Pick<SalaryStructureRecord, 'lines'>): StructureLine[] {
  return JSON.parse(structure.lines) as StructureLine[];
}

/**
 * Pay for one month. Fixed amounts are reduced for unpaid days when the component says so;
 * percentages are taken on what was actually earned, so they follow by themselves.
 */
export function calculatePay(structure: readonly StructureLine[], components: ReadonlyMap<string, PayComponentRecord>, days: { paidDays: number; totalDays: number }, adjustments: readonly Adjustment[]) {
  const used = structure
    .flatMap((line) => {
      const component = components.get(line.componentId);
      return component ? [{ component, value: line.value }] : [];
    })
    .sort((a, b) => a.component.sortOrder - b.component.sortOrder || a.component.code.localeCompare(b.component.code));
  const capped = (component: PayComponentRecord, amount: string) => (component.maxAmount !== null && compareMoney(amount, component.maxAmount) > 0 ? component.maxAmount : amount);
  const amounts = new Map<string, string>();
  for (const { component, value } of used.filter((item) => item.component.method === 'FIXED')) {
    amounts.set(component.id, capped(component, component.proRata ? prorate(value, days.paidDays.toFixed(2), days.totalDays.toFixed(2)) : days.paidDays > 0 ? value : '0.00'));
  }
  for (const { component, value } of used.filter((item) => item.component.method === 'PERCENT_OF_COMPONENT')) {
    amounts.set(component.id, capped(component, percentOf(amounts.get(component.baseComponentId ?? '') ?? '0', value)));
  }
  const regularGross = sumMoney(used.filter((item) => item.component.kind === 'EARNING').map((item) => amounts.get(item.component.id) ?? '0'));
  for (const { component, value } of used.filter((item) => item.component.method === 'PERCENT_OF_GROSS')) {
    amounts.set(component.id, capped(component, percentOf(regularGross, value)));
  }
  const lines: PayLine[] = [
    ...used.map(({ component }) => ({ code: component.code, name: component.name, kind: component.kind, amount: sumMoney([amounts.get(component.id) ?? '0']) })),
    ...adjustments.map((item) => ({ code: '', name: item.label, kind: item.kind, amount: sumMoney([item.amount]) })),
  ];
  const total = (kind: PayComponentKind) => sumMoney(lines.filter((line) => line.kind === kind).map((line) => line.amount));
  const gross = total('EARNING');
  const deductions = total('DEDUCTION');
  return { lines, gross, deductions, net: subtractMoney(gross, deductions) };
}
