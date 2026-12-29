import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import type { EmployeeRecord } from '../../../shared/types/hr.js';
import type { PayComponentRecord, PayrollRunRecord, PayslipRecord, SalaryStructureRecord } from '../../../shared/types/office.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import { normalizeMoney, sumMoney } from '../../../shared/utils/decimal.js';
import { loadPeople, localToday, maybePerson, personOf } from '../../../shared/utils/people.js';
import { auditWrite, employeeBrief, employeeOfUser, ensure, fullName, monthRange, requireEmployee } from '../../hr/services/hr-shared.js';
import type { AdjustmentsInput, ComponentInput, PayrollDecisionInput, SalaryInput } from '../validators/payroll.schema.js';
import { calculatePay, linesOf, loadPayrollRules, payDays, type Adjustment, type PayDays, type PayLine } from './payroll-calc.js';

export type PayrollActor = { userId: string; /** payroll.manage */ manage: boolean; /** payroll.approve */ approve: boolean };

type SlipDetails = {
  company: string;
  employee: { code: string; name: string; department: string | null; designation: string | null; joiningDate: string };
  days: PayDays;
  lines: PayLine[];
};

const ensureReader = (actor: PayrollActor) => ensure(actor.manage || actor.approve, 'You do not have access to payroll.');
const ensureManager = (actor: PayrollActor) => ensure(actor.manage, 'You do not have permission to prepare payroll.');

export const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const audit = (transaction: DataStore, tenantId: string, actor: PayrollActor, action: string, entityType: string, entityId: string, meta: RequestMeta, extra: Record<string, string>) =>
  auditWrite(transaction, { tenantId, actorUserId: actor.userId, action, entityType, entityId, meta, extra });

// ---------- components ----------

const componentView = (component: PayComponentRecord) => {
  const { tenantId: _tenantId, createdAt: _createdAt, updatedAt: _updatedAt, ...view } = component;
  return view;
};

const bySortOrder = (a: PayComponentRecord, b: PayComponentRecord) => (a.kind === b.kind ? a.sortOrder - b.sortOrder || a.code.localeCompare(b.code) : a.kind === 'EARNING' ? -1 : 1);

export async function listComponents(store: DataStore, tenantId: string, actor: PayrollActor) {
  ensureReader(actor);
  return { components: (await store.office.payComponents.list(tenantId)).sort(bySortOrder).map(componentView), can: { manage: actor.manage } };
}

async function checkedComponent(store: DataStore, tenantId: string, input: ComponentInput, id: string | null) {
  if (input.method === 'PERCENT_OF_GROSS' && input.kind === 'EARNING') {
    throw new AppError(422, 'INVALID_METHOD', 'Only a deduction can be a percentage of gross pay.');
  }
  if (input.method !== 'FIXED' && Number(input.defaultValue) > 100) {
    throw new AppError(422, 'INVALID_PERCENT', 'A percentage cannot be more than 100.');
  }
  if (input.method === 'PERCENT_OF_COMPONENT') {
    const base = input.baseComponentId ? await store.office.payComponents.findById(tenantId, input.baseComponentId) : null;
    if (!base || base.id === id || base.kind !== 'EARNING' || base.method !== 'FIXED') {
      throw new AppError(422, 'INVALID_BASE', 'Choose a fixed-amount earning to take the percentage of.');
    }
  }
  return {
    ...input,
    baseComponentId: input.method === 'PERCENT_OF_COMPONENT' ? input.baseComponentId : null,
    proRata: input.method === 'FIXED' && input.proRata,
    defaultValue: normalizeMoney(input.defaultValue),
    maxAmount: input.maxAmount === null ? null : normalizeMoney(input.maxAmount),
  };
}

export async function saveComponent(store: DataStore, tenantId: string, actor: PayrollActor, id: string | null, input: ComponentInput, meta: RequestMeta) {
  ensureManager(actor);
  const current = id ? await store.office.payComponents.findById(tenantId, id) : null;
  if (id && !current) {
    throw new AppError(404, 'NOT_FOUND', 'That pay component was not found.');
  }
  const values = await checkedComponent(store, tenantId, input, id);
  if (current && (current.kind !== values.kind || current.method !== values.method)) {
    const structures = await store.office.salaryStructures.list(tenantId);
    const others = await store.office.payComponents.list(tenantId, { where: { baseComponentId: current.id } });
    if (others.length > 0 || structures.some((structure) => linesOf(structure).some((line) => line.componentId === current.id))) {
      throw new AppError(409, 'COMPONENT_IN_USE', 'This component is used in salaries. Make it inactive and add a new one instead of changing how it works.');
    }
  }
  await store.transaction(async (transaction) => {
    const saved = current ? await transaction.office.payComponents.update(tenantId, current.id, values) : await transaction.office.payComponents.insert({ tenantId, ...values });
    await audit(transaction, tenantId, actor, current ? 'payroll.component_updated' : 'payroll.component_created', 'pay_component', saved!.id, meta, { code: values.code });
  });
  return listComponents(store, tenantId, actor);
}

// ---------- salaries ----------

/** The salary in force at the end of a month. Salaries start on the first of a month, so one applies to the whole month. */
function structureFor(structures: readonly SalaryStructureRecord[], employeeId: string, month: string): SalaryStructureRecord | null {
  return structures.filter((item) => item.employeeId === employeeId && item.effectiveFrom <= `${month}-01`).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0] ?? null;
}

const FULL_MONTH = { paidDays: 1, totalDays: 1 };

export async function listSalaries(store: DataStore, tenantId: string, actor: PayrollActor) {
  ensureReader(actor);
  const today = localToday();
  const month = today.slice(0, 7);
  const [employees, structures, components, masters] = await Promise.all([
    store.hr.employees.list(tenantId),
    store.office.salaryStructures.list(tenantId),
    store.office.payComponents.list(tenantId),
    store.hr.masters.list(tenantId),
  ]);
  const byId = new Map(components.map((component) => [component.id, component]));
  const names = new Map(masters.map((master) => [master.id, master.name]));
  return {
    employees: employees
      .filter((employee) => employee.separationDate === null || employee.separationDate >= monthRange(month).from)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((employee) => {
        const history = structures.filter((item) => item.employeeId === employee.id).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
        const current = structureFor(structures, employee.id, month) ?? history.at(-1) ?? null;
        const pay = current ? calculatePay(linesOf(current), byId, FULL_MONTH, []) : null;
        return {
          employee: employeeBrief(employee),
          designation: employee.designationId ? (names.get(employee.designationId) ?? null) : null,
          joiningDate: employee.joiningDate,
          salary: current && pay ? { fromMonth: current.effectiveFrom.slice(0, 7), lines: linesOf(current), gross: pay.gross, deductions: pay.deductions, net: pay.net } : null,
          history: history.map((item) => ({ fromMonth: item.effectiveFrom.slice(0, 7), gross: calculatePay(linesOf(item), byId, FULL_MONTH, []).gross })),
        };
      }),
    can: { manage: actor.manage },
  };
}

export async function saveSalary(store: DataStore, tenantId: string, actor: PayrollActor, employeeId: string, input: SalaryInput, meta: RequestMeta) {
  ensureManager(actor);
  const employee = await requireEmployee(store, tenantId, employeeId);
  ensure(employee.userId !== actor.userId, 'You cannot set your own salary.');
  const components = new Map((await store.office.payComponents.list(tenantId)).map((component) => [component.id, component]));
  const chosen = new Set<string>();
  for (const line of input.lines) {
    const component = components.get(line.componentId);
    if (!component || component.status !== 'ACTIVE') {
      throw new AppError(422, 'INVALID_COMPONENT', 'Choose active pay components.');
    }
    if (chosen.has(component.id)) {
      throw new AppError(422, 'DUPLICATE_COMPONENT', `${component.name} appears twice.`);
    }
    if (component.method !== 'FIXED' && Number(line.value) > 100) {
      throw new AppError(422, 'INVALID_PERCENT', `${component.name}: a percentage cannot be more than 100.`);
    }
    chosen.add(component.id);
  }
  for (const id of chosen) {
    const component = components.get(id)!;
    if (component.baseComponentId && !chosen.has(component.baseComponentId)) {
      throw new AppError(422, 'BASE_MISSING', `${component.name} is a percentage of ${components.get(component.baseComponentId)?.name ?? 'another component'}. Add that too.`);
    }
  }
  const runs = await store.office.payrollRuns.list(tenantId);
  if (runs.some((run) => run.status !== 'DRAFT' && run.month >= input.month)) {
    throw new AppError(409, 'PAYROLL_CLOSED', `Payroll for ${monthLabel(input.month)} or later is already submitted. Start the new salary from a later month.`);
  }
  const effectiveFrom = `${input.month}-01`;
  const lines = JSON.stringify(input.lines.map((line) => ({ componentId: line.componentId, value: normalizeMoney(line.value) })));
  await store.transaction(async (transaction) => {
    const [existing] = await transaction.office.salaryStructures.list(tenantId, { where: { employeeId, effectiveFrom } });
    const saved = existing
      ? await transaction.office.salaryStructures.update(tenantId, existing.id, { lines, createdById: actor.userId })
      : await transaction.office.salaryStructures.insert({ tenantId, employeeId, effectiveFrom, lines, createdById: actor.userId });
    // Amounts stay out of the audit log, which more people can read.
    await audit(transaction, tenantId, actor, 'payroll.salary_set', 'salary_structure', saved!.id, meta, { employee: employee.code, from: input.month });
  });
  return listSalaries(store, tenantId, actor);
}

// ---------- monthly run ----------

async function requireRun(store: DataStore, tenantId: string, id: string): Promise<PayrollRunRecord> {
  const run = await store.office.payrollRuns.findById(tenantId, id);
  if (!run) {
    throw new AppError(404, 'NOT_FOUND', 'That payroll was not found.');
  }
  return run;
}

function requireDraft(run: PayrollRunRecord): void {
  if (run.status !== 'DRAFT') {
    throw new AppError(409, 'PAYROLL_LOCKED', 'Only a draft payroll can be changed.');
  }
}

const onRoll = (employees: readonly EmployeeRecord[], month: string) => {
  const { from, to } = monthRange(month);
  return employees.filter((employee) => employee.joiningDate <= to && (employee.separationDate === null || employee.separationDate >= from));
};

/** Attendance and leave that HR still has to review for this month (BRD 3: payroll comes after that review). */
async function pendingReview(store: DataStore, tenantId: string, employees: readonly EmployeeRecord[], month: string) {
  const { from, to } = monthRange(month);
  const ids = new Set(employees.map((employee) => employee.id));
  const [punches, regularisations, leaves] = await Promise.all([
    store.hr.punches.list(tenantId, { where: { status: 'EXCEPTION' }, range: { field: 'workDate', from, to } }),
    store.hr.regularisations.list(tenantId, { where: { status: 'PENDING' }, range: { field: 'workDate', from, to } }),
    store.hr.leaveRequests.list(tenantId, { where: { status: 'PENDING' }, range: { field: 'fromDate', to } }),
  ]);
  return {
    punches: punches.filter((item) => ids.has(item.employeeId)).length,
    regularisations: regularisations.filter((item) => ids.has(item.employeeId)).length,
    leave: leaves.filter((item) => ids.has(item.employeeId) && item.toDate >= from).length,
  };
}

/** Works the month out again from attendance and salaries, keeping one-off lines already entered. */
async function calculateRun(transaction: DataStore, tenantId: string, run: PayrollRunRecord): Promise<PayrollRunRecord> {
  const rules = await loadPayrollRules(transaction, tenantId);
  const employees = onRoll(await transaction.hr.employees.list(tenantId), run.month);
  const structures = await transaction.office.salaryStructures.list(tenantId);
  const components = new Map((await transaction.office.payComponents.list(tenantId)).map((component) => [component.id, component]));
  const names = new Map((await transaction.hr.masters.list(tenantId)).map((master) => [master.id, master.name]));
  const company = (await transaction.tenants.findById(tenantId))?.name ?? '';
  const existing = new Map((await transaction.office.payslips.list(tenantId, { where: { runId: run.id } })).map((slip) => [slip.employeeId, slip]));
  const paid = employees.flatMap((employee) => {
    const structure = structureFor(structures, employee.id, run.month);
    return structure ? [{ employee, structure }] : [];
  });
  const days = await payDays(transaction, tenantId, paid.map((item) => item.employee), run.month, rules);
  const totals = { gross: [] as string[], deductions: [] as string[], net: [] as string[] };
  for (const { employee, structure } of paid) {
    const slip = existing.get(employee.id);
    existing.delete(employee.id);
    const adjustments = slip ? (JSON.parse(slip.adjustments) as Adjustment[]) : [];
    const employeeDays = days.get(employee.id)!;
    const pay = calculatePay(linesOf(structure), components, employeeDays, adjustments);
    const details: SlipDetails = {
      company,
      employee: {
        code: employee.code,
        name: fullName(employee),
        department: employee.departmentId ? (names.get(employee.departmentId) ?? null) : null,
        designation: employee.designationId ? (names.get(employee.designationId) ?? null) : null,
        joiningDate: employee.joiningDate,
      },
      days: employeeDays,
      lines: pay.lines,
    };
    const values = {
      details: JSON.stringify(details),
      totalDays: employeeDays.totalDays.toFixed(2),
      paidDays: employeeDays.paidDays.toFixed(2),
      gross: pay.gross,
      deductions: pay.deductions,
      net: pay.net,
    };
    if (slip) {
      await transaction.office.payslips.update(tenantId, slip.id, values);
    } else {
      await transaction.office.payslips.insert({ tenantId, runId: run.id, employeeId: employee.id, month: run.month, adjustments: '[]', ...values });
    }
    totals.gross.push(pay.gross);
    totals.deductions.push(pay.deductions);
    totals.net.push(pay.net);
  }
  for (const stale of existing.values()) {
    await transaction.office.payslips.remove(tenantId, stale.id);
  }
  return (await transaction.office.payrollRuns.update(tenantId, run.id, {
    basis: rules.basis,
    employeeCount: paid.length,
    gross: sumMoney(totals.gross),
    deductions: sumMoney(totals.deductions),
    net: sumMoney(totals.net),
    calculatedAt: new Date(),
  }))!;
}

const runBrief = (run: PayrollRunRecord) => ({
  id: run.id, month: run.month, status: run.status, employeeCount: run.employeeCount, gross: run.gross, deductions: run.deductions, net: run.net, remarks: run.remarks,
});

export async function listRuns(store: DataStore, tenantId: string, actor: PayrollActor) {
  ensureReader(actor);
  const [runs, employees, structures, components] = await Promise.all([
    store.office.payrollRuns.list(tenantId),
    store.hr.employees.list(tenantId),
    store.office.salaryStructures.list(tenantId),
    store.office.payComponents.list(tenantId, { where: { status: 'ACTIVE' } }),
  ]);
  const month = localToday().slice(0, 7);
  const active = onRoll(employees, month);
  return {
    runs: runs.sort((a, b) => b.month.localeCompare(a.month)).map(runBrief),
    setup: { components: components.length, employees: active.length, withoutSalary: active.filter((employee) => !structures.some((item) => item.employeeId === employee.id)).length },
    can: { manage: actor.manage, approve: actor.approve },
  };
}

export async function getRun(store: DataStore, tenantId: string, actor: PayrollActor, id: string) {
  ensureReader(actor);
  const run = await requireRun(store, tenantId, id);
  const [slips, employees, structures, rules] = await Promise.all([
    store.office.payslips.list(tenantId, { where: { runId: id } }),
    store.hr.employees.list(tenantId),
    store.office.salaryStructures.list(tenantId),
    loadPayrollRules(store, tenantId),
  ]);
  const roll = onRoll(employees, run.month);
  const draft = run.status === 'DRAFT';
  const review = draft ? await pendingReview(store, tenantId, roll, run.month) : { punches: 0, regularisations: 0, leave: 0 };
  const people = await loadPeople(store, [run.createdById, run.submittedById, run.decidedById]);
  const missing = draft ? roll.filter((employee) => !structureFor(structures, employee.id, run.month)).map(employeeBrief) : [];
  const problems = draft ? problemsOf(run, slips, review, rules.beforeMonthEnd) : [];
  return {
    run: {
      ...runBrief(run),
      basis: run.basis,
      calculatedAt: run.calculatedAt.toISOString(),
      createdBy: personOf(people, run.createdById),
      submittedBy: maybePerson(people, run.submittedById),
      submittedAt: run.submittedAt?.toISOString() ?? null,
      decidedBy: maybePerson(people, run.decidedById),
      decidedAt: run.decidedAt?.toISOString() ?? null,
    },
    payslips: slips.map(slipView).sort((a, b) => a.employee.code.localeCompare(b.employee.code)),
    withoutSalary: missing,
    review,
    problems,
    can: {
      edit: draft && actor.manage,
      submit: draft && actor.manage && problems.length === 0,
      decide: run.status === 'SUBMITTED' && actor.approve && run.submittedById !== actor.userId,
    },
    submittedByYou: run.status === 'SUBMITTED' && run.submittedById === actor.userId,
  };
}

function problemsOf(run: PayrollRunRecord, slips: readonly PayslipRecord[], review: { punches: number; regularisations: number; leave: number }, beforeMonthEnd: boolean): string[] {
  const problems: string[] = [];
  const waiting = [
    review.punches ? `${review.punches} punch exception${review.punches === 1 ? '' : 's'}` : null,
    review.regularisations ? `${review.regularisations} regularisation${review.regularisations === 1 ? '' : 's'}` : null,
    review.leave ? `${review.leave} leave request${review.leave === 1 ? '' : 's'}` : null,
  ].filter(Boolean);
  if (waiting.length > 0) {
    problems.push(`HR still has to review ${waiting.join(', ')} for ${monthLabel(run.month)}.`);
  }
  if (!beforeMonthEnd && monthRange(run.month).to >= localToday()) {
    problems.push(`${monthLabel(run.month)} is not over yet.`);
  }
  if (slips.length === 0) {
    problems.push('No employee has a salary for this month.');
  }
  for (const slip of slips) {
    if (slip.net.startsWith('-')) {
      problems.push(`${(JSON.parse(slip.details) as SlipDetails).employee.name}: deductions are more than earnings.`);
    }
  }
  return problems;
}

export async function createRun(store: DataStore, tenantId: string, actor: PayrollActor, month: string, meta: RequestMeta) {
  ensureManager(actor);
  if (month > localToday().slice(0, 7)) {
    throw new AppError(422, 'FUTURE_MONTH', 'Payroll cannot be started for a future month.');
  }
  const run = await store.transaction(async (transaction) => {
    const created = await transaction.office.payrollRuns.insert({
      tenantId, month, status: 'DRAFT', basis: '', employeeCount: 0, gross: '0.00', deductions: '0.00', net: '0.00', calculatedAt: new Date(),
      submittedById: null, submittedAt: null, decidedById: null, decidedAt: null, remarks: null, createdById: actor.userId,
    });
    await calculateRun(transaction, tenantId, created);
    await audit(transaction, tenantId, actor, 'payroll.created', 'payroll', created.id, meta, { month });
    return created;
  });
  return getRun(store, tenantId, actor, run.id);
}

export async function recalculateRun(store: DataStore, tenantId: string, actor: PayrollActor, id: string) {
  ensureManager(actor);
  requireDraft(await requireRun(store, tenantId, id));
  await store.transaction(async (transaction) => {
    await calculateRun(transaction, tenantId, await requireRun(transaction, tenantId, id));
  });
  return getRun(store, tenantId, actor, id);
}

export async function discardRun(store: DataStore, tenantId: string, actor: PayrollActor, id: string, meta: RequestMeta) {
  ensureManager(actor);
  const run = await requireRun(store, tenantId, id);
  requireDraft(run);
  await store.transaction(async (transaction) => {
    for (const slip of await transaction.office.payslips.list(tenantId, { where: { runId: id } })) {
      await transaction.office.payslips.remove(tenantId, slip.id);
    }
    await transaction.office.payrollRuns.remove(tenantId, id);
    await audit(transaction, tenantId, actor, 'payroll.discarded', 'payroll', id, meta, { month: run.month });
  });
  return listRuns(store, tenantId, actor);
}

export async function setAdjustments(store: DataStore, tenantId: string, actor: PayrollActor, slipId: string, input: AdjustmentsInput, meta: RequestMeta) {
  ensureManager(actor);
  const slip = await requireSlip(store, tenantId, slipId);
  const run = await requireRun(store, tenantId, slip.runId);
  requireDraft(run);
  const employee = await requireEmployee(store, tenantId, slip.employeeId);
  ensure(employee.userId !== actor.userId, 'You cannot change your own pay.');
  await store.transaction(async (transaction) => {
    await transaction.office.payslips.update(tenantId, slipId, { adjustments: JSON.stringify(input.adjustments) });
    await calculateRun(transaction, tenantId, run);
    await audit(transaction, tenantId, actor, 'payroll.adjusted', 'payroll', run.id, meta, { month: run.month, employee: employee.code });
  });
  return getRun(store, tenantId, actor, run.id);
}

export async function submitRun(store: DataStore, tenantId: string, actor: PayrollActor, id: string, meta: RequestMeta) {
  ensureManager(actor);
  requireDraft(await requireRun(store, tenantId, id));
  await store.transaction(async (transaction) => {
    // Attendance may have changed since the last calculation.
    const run = await calculateRun(transaction, tenantId, await requireRun(transaction, tenantId, id));
    const roll = onRoll(await transaction.hr.employees.list(tenantId), run.month);
    const slips = await transaction.office.payslips.list(tenantId, { where: { runId: id } });
    const problems = problemsOf(run, slips, await pendingReview(transaction, tenantId, roll, run.month), (await loadPayrollRules(transaction, tenantId)).beforeMonthEnd);
    if (problems.length > 0) {
      throw new AppError(409, 'PAYROLL_NOT_READY', problems.join(' '));
    }
    await transaction.office.payrollRuns.update(tenantId, id, { status: 'SUBMITTED', submittedById: actor.userId, submittedAt: new Date(), decidedById: null, decidedAt: null, remarks: null });
    await audit(transaction, tenantId, actor, 'payroll.submitted', 'payroll', id, meta, { month: run.month });
  });
  return getRun(store, tenantId, actor, id);
}

export async function decideRun(store: DataStore, tenantId: string, actor: PayrollActor, id: string, input: PayrollDecisionInput, meta: RequestMeta) {
  ensure(actor.approve, 'You do not have permission to approve payroll.');
  const run = await requireRun(store, tenantId, id);
  if (run.status !== 'SUBMITTED') {
    throw new AppError(409, 'PAYROLL_NOT_PENDING', 'This payroll is not waiting for approval.');
  }
  if (run.submittedById === actor.userId) {
    throw new AppError(403, 'SAME_PERSON', 'The person who submitted payroll cannot approve it.');
  }
  const approve = input.decision === 'APPROVE';
  await store.transaction(async (transaction) => {
    await transaction.office.payrollRuns.update(tenantId, id, { status: approve ? 'APPROVED' : 'DRAFT', decidedById: actor.userId, decidedAt: new Date(), remarks: input.remarks });
    await audit(transaction, tenantId, actor, approve ? 'payroll.approved' : 'payroll.sent_back', 'payroll', id, meta, { month: run.month, remarks: input.remarks ?? '' });
  });
  return getRun(store, tenantId, actor, id);
}

// ---------- payslips ----------

function slipView(slip: PayslipRecord) {
  const details = JSON.parse(slip.details) as SlipDetails;
  return {
    id: slip.id,
    month: slip.month,
    company: details.company,
    employee: { id: slip.employeeId, ...details.employee },
    days: details.days,
    lines: details.lines,
    adjustments: JSON.parse(slip.adjustments) as Adjustment[],
    gross: slip.gross,
    deductions: slip.deductions,
    net: slip.net,
  };
}

async function requireSlip(store: DataStore, tenantId: string, id: string): Promise<PayslipRecord> {
  const slip = await store.office.payslips.findById(tenantId, id);
  if (!slip) {
    throw new AppError(404, 'NOT_FOUND', 'That payslip was not found.');
  }
  return slip;
}

/** An employee sees only their own payslips, and only once payroll is approved. */
export async function getPayslip(store: DataStore, tenantId: string, actor: PayrollActor, id: string) {
  const slip = await requireSlip(store, tenantId, id);
  const run = await requireRun(store, tenantId, slip.runId);
  if (!actor.manage && !actor.approve) {
    const self = await employeeOfUser(store, tenantId, actor.userId);
    if (self?.id !== slip.employeeId || run.status !== 'APPROVED') {
      throw new AppError(404, 'NOT_FOUND', 'That payslip was not found.');
    }
  }
  return { ...slipView(slip), status: run.status, approvedAt: run.status === 'APPROVED' ? (run.decidedAt?.toISOString() ?? null) : null };
}

export async function myPayslips(store: DataStore, tenantId: string, userId: string) {
  const self = await employeeOfUser(store, tenantId, userId);
  if (!self) {
    return { payslips: [] };
  }
  const [slips, runs] = await Promise.all([
    store.office.payslips.list(tenantId, { where: { employeeId: self.id } }),
    store.office.payrollRuns.list(tenantId, { where: { status: 'APPROVED' } }),
  ]);
  const approved = new Set(runs.map((run) => run.id));
  return {
    payslips: slips
      .filter((slip) => approved.has(slip.runId))
      .sort((a, b) => b.month.localeCompare(a.month))
      .map((slip) => ({ id: slip.id, month: slip.month, gross: slip.gross, deductions: slip.deductions, net: slip.net, paidDays: slip.paidDays, totalDays: slip.totalDays })),
  };
}

/** Status only, for the HR dashboard: last month's payroll. */
export async function payrollStatus(store: DataStore, tenantId: string) {
  const [year, month] = localToday().split('-').map(Number);
  const previous = new Date(Date.UTC(year!, month! - 2, 1)).toISOString().slice(0, 7);
  const [run] = await store.office.payrollRuns.list(tenantId, { where: { month: previous } });
  return { month: previous, status: run?.status ?? ('NOT_STARTED' as const) };
}
