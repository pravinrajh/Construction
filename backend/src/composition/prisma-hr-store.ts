import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../shared/errors/app-error.js';
import type { DataStore } from '../shared/types/data-store.js';
import { HR_DATE_FIELDS, HR_LABELS, type HrFilter, type HrTable, type HrTableName } from '../shared/types/hr.js';
import { OFFICE_TABLES, type OfficeTableName } from '../shared/types/office.js';

type Db = Prisma.TransactionClient | PrismaClient;
type Row = Record<string, unknown>;

/** The handful of delegate methods the HR tables use; every Prisma model delegate has them. */
type Delegate = {
  create(args: { data: Row }): Promise<Row>;
  update(args: { where: { id: string }; data: Row }): Promise<Row>;
  findFirst(args: { where: Row }): Promise<Row | null>;
  findMany(args: { where: Row; orderBy: Row[] }): Promise<Row[]>;
  deleteMany(args: { where: Row }): Promise<{ count: number }>;
};

const DELEGATES: Record<HrTableName, (db: Db) => unknown> = {
  masters: (db) => db.hrMaster,
  sites: (db) => db.workSite,
  employees: (db) => db.employee,
  events: (db) => db.employeeEvent,
  assignments: (db) => db.siteAssignment,
  punches: (db) => db.attendancePunch,
  regularisations: (db) => db.attendanceRegularisation,
  holidays: (db) => db.holiday,
  leaveTypes: (db) => db.leaveType,
  allocations: (db) => db.leaveAllocation,
  leaveRequests: (db) => db.leaveRequest,
};

const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);
const isoDate = (value: Date) => value.toISOString().slice(0, 10);

const OFFICE_DELEGATES: Record<OfficeTableName, (db: Db) => unknown> = {
  poCharges: (db) => db.poCharge,
  poTemplates: (db) => db.poTemplate,
  payComponents: (db) => db.payComponent,
  salaryStructures: (db) => db.salaryStructure,
  payrollRuns: (db) => db.payrollRun,
  payslips: (db) => db.payslip,
  notifications: (db) => db.notification,
  emails: (db) => db.emailOutbox,
  documents: (db) => db.recordDocument,
  accountingEntries: (db) => db.accountingEntry,
};

type TableOptions = { dates: readonly string[]; decimals: readonly string[]; label: string };

function table<R>(source: unknown, options: TableOptions): HrTable<R> {
  const delegate = source as Delegate;
  const dateFields = new Set(options.dates);

  const toColumn = (field: string, value: unknown) => (dateFields.has(field) && typeof value === 'string' ? toDate(value) : value);
  const columns = (input: Row) => Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined).map(([field, value]) => [field, toColumn(field, value)]));
  const fromRow = (row: Row) => {
    const record: Row = { ...row };
    for (const field of dateFields) {
      const value = record[field];
      record[field] = value instanceof Date ? isoDate(value) : value ?? null;
    }
    for (const field of options.decimals) {
      const value = record[field];
      record[field] = value === null || value === undefined ? null : (value as Prisma.Decimal).toFixed(2);
    }
    return record as R;
  };
  const where = (tenantId: string, filter: HrFilter<R> | undefined) => {
    const conditions: Row = { tenantId };
    for (const [field, value] of Object.entries((filter?.where ?? {}) as Row)) {
      if (value === undefined) {
        continue;
      }
      conditions[field] = Array.isArray(value) ? { in: value.map((item) => toColumn(field, item)) } : toColumn(field, value);
    }
    const range = filter?.range;
    if (range && (range.from || range.to)) {
      conditions[range.field] = {
        ...(range.from ? { gte: toColumn(range.field, range.from) } : {}),
        ...(range.to ? { lte: toColumn(range.field, range.to) } : {}),
      };
    }
    return conditions;
  };
  const conflict = (error: unknown): never => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppError(409, 'DUPLICATE', `${options.label} already exists.`);
    }
    throw error;
  };

  return {
    async insert(input) {
      try {
        return fromRow(await delegate.create({ data: columns(input as Row) }));
      } catch (error) {
        return conflict(error);
      }
    },
    async update(tenantId, id, patch) {
      const current = await delegate.findFirst({ where: { tenantId, id } });
      if (!current) {
        return null;
      }
      try {
        return fromRow(await delegate.update({ where: { id }, data: columns(patch as Row) }));
      } catch (error) {
        return conflict(error);
      }
    },
    async findById(tenantId, id) {
      const row = await delegate.findFirst({ where: { tenantId, id } });
      return row ? fromRow(row) : null;
    },
    async list(tenantId, filter) {
      const rows = await delegate.findMany({ where: where(tenantId, filter), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
      return rows.map(fromRow);
    },
    async remove(tenantId, id) {
      return (await delegate.deleteMany({ where: { tenantId, id } })).count > 0;
    },
  };
}

export function bindHrStore(db: Db): Pick<DataStore, 'hr' | 'office'> {
  const hr = (Object.keys(DELEGATES) as HrTableName[]).map((name) => [name, table(DELEGATES[name](db), { dates: HR_DATE_FIELDS[name], decimals: [], label: HR_LABELS[name] })]);
  const office = (Object.keys(OFFICE_DELEGATES) as OfficeTableName[]).map((name) => [name, table(OFFICE_DELEGATES[name](db), OFFICE_TABLES[name])]);
  return { hr: Object.fromEntries(hr) as DataStore['hr'], office: Object.fromEntries(office) as DataStore['office'] };
}
