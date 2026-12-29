import type { DataStore } from '../../../shared/types/data-store.js';
import { HR_SETTINGS, type HrMasterRecord, type LeaveTypeRecord, type WorkSiteRecord } from '../../../shared/types/hr.js';
import type { RequestMeta } from '../../../shared/types/records.js';
import type { HolidayInput, HrRulesInput, LeaveTypeInput, MasterInput, MasterUpdateInput, SiteInput } from '../validators/hr.schema.js';
import { auditWrite, ensure, ensureHrReader, invalid, loadHrRules, localToday, notFound, type HrActor } from './hr-shared.js';

const nameKey = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ');

function presentSite(site: WorkSiteRecord, projects: Map<string, { id: string; code: string; name: string }>) {
  return {
    id: site.id,
    code: site.code,
    name: site.name,
    project: site.projectId ? (projects.get(site.projectId) ?? null) : null,
    address: site.address,
    latitude: site.latitude,
    longitude: site.longitude,
    radiusM: site.radiusM,
    mapped: site.latitude !== null && site.longitude !== null,
    status: site.status,
  };
}

export async function siteViews(store: DataStore, tenantId: string, sites: readonly WorkSiteRecord[]) {
  const projectIds = [...new Set(sites.flatMap((site) => (site.projectId ? [site.projectId] : [])))];
  const projects = await store.projects.findManyByIds(tenantId, projectIds);
  const briefs = new Map(projects.map((project) => [project.id, { id: project.id, code: project.code, name: project.name }]));
  return sites.map((site) => presentSite(site, briefs));
}

const masterView = (master: HrMasterRecord) => ({ id: master.id, kind: master.kind, name: master.name, status: master.status });
const leaveTypeView = (type: LeaveTypeRecord) => ({
  id: type.id,
  code: type.code,
  name: type.name,
  annualDays: type.annualDays,
  paid: type.paid,
  allowHalfDay: type.allowHalfDay,
  status: type.status,
});
export { leaveTypeView };

/** Everything the HR setup screens and forms need. */
export async function hrMasters(store: DataStore, tenantId: string, actor: HrActor, year: number | null) {
  ensureHrReader(actor);
  const holidayYear = year ?? Number(localToday().slice(0, 4));
  const [masters, sites, leaveTypes, holidays, rules, projects] = await Promise.all([
    store.hr.masters.list(tenantId),
    store.hr.sites.list(tenantId),
    store.hr.leaveTypes.list(tenantId),
    store.hr.holidays.list(tenantId, { range: { field: 'date', from: `${holidayYear}-01-01`, to: `${holidayYear}-12-31` } }),
    loadHrRules(store, tenantId),
    store.projects.list(tenantId, { q: null, status: null, visibleTo: null, page: 1, pageSize: 500 }),
  ]);
  const byName = <T extends { name: string }>(rows: T[]) => [...rows].sort((a, b) => a.name.localeCompare(b.name));
  return {
    departments: byName(masters.filter((master) => master.kind === 'DEPARTMENT')).map(masterView),
    designations: byName(masters.filter((master) => master.kind === 'DESIGNATION')).map(masterView),
    sites: await siteViews(store, tenantId, [...sites].sort((a, b) => a.code.localeCompare(b.code))),
    leaveTypes: [...leaveTypes].sort((a, b) => a.code.localeCompare(b.code)).map(leaveTypeView),
    holidays: [...holidays].sort((a, b) => a.date.localeCompare(b.date)).map((holiday) => ({ id: holiday.id, date: holiday.date, name: holiday.name })),
    holidayYear,
    rules,
    projects: projects.items.map((project) => ({ id: project.id, code: project.code, name: project.name })),
    can: { manage: actor.hrManage },
  };
}

export async function createMaster(store: DataStore, tenantId: string, actor: HrActor, input: MasterInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change HR masters.');
  return store.transaction(async (transaction) => {
    const master = await transaction.hr.masters.insert({ tenantId, kind: input.kind, name: input.name, nameKey: nameKey(input.name), status: 'ACTIVE' });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.master.create', entityType: 'hr_master', entityId: master.id, meta, extra: { name: master.name } });
    return masterView(master);
  });
}

export async function updateMaster(store: DataStore, tenantId: string, actor: HrActor, id: string, input: MasterUpdateInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change HR masters.');
  return store.transaction(async (transaction) => {
    const master = (await transaction.hr.masters.update(tenantId, id, { name: input.name, nameKey: nameKey(input.name), status: input.status })) ?? notFound('That department or designation');
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.master.update', entityType: 'hr_master', entityId: id, meta, extra: { name: master.name, status: master.status } });
    return masterView(master);
  });
}

async function checkProject(store: DataStore, tenantId: string, projectId: string | null) {
  if (projectId && !(await store.projects.findById(tenantId, projectId))) {
    invalid('INVALID_PROJECT', 'That project was not found.');
  }
}

export async function createSite(store: DataStore, tenantId: string, actor: HrActor, input: SiteInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change sites.');
  await checkProject(store, tenantId, input.projectId);
  return store.transaction(async (transaction) => {
    const site = await transaction.hr.sites.insert({ tenantId, ...input });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.site.create', entityType: 'work_site', entityId: site.id, meta, extra: { code: site.code } });
    return (await siteViews(transaction, tenantId, [site]))[0]!;
  });
}

export async function updateSite(store: DataStore, tenantId: string, actor: HrActor, id: string, input: SiteInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change sites.');
  await checkProject(store, tenantId, input.projectId);
  return store.transaction(async (transaction) => {
    const site = (await transaction.hr.sites.update(tenantId, id, input)) ?? notFound('That site');
    await auditWrite(transaction, {
      tenantId,
      actorUserId: actor.userId,
      action: 'hr.site.update',
      entityType: 'work_site',
      entityId: id,
      meta,
      extra: { code: site.code, radiusM: String(site.radiusM), status: site.status },
    });
    return (await siteViews(transaction, tenantId, [site]))[0]!;
  });
}

export async function createHoliday(store: DataStore, tenantId: string, actor: HrActor, input: HolidayInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change the holiday calendar.');
  return store.transaction(async (transaction) => {
    const holiday = await transaction.hr.holidays.insert({ tenantId, date: input.date, name: input.name });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.holiday.create', entityType: 'holiday', entityId: holiday.id, meta, extra: { date: holiday.date } });
    return { id: holiday.id, date: holiday.date, name: holiday.name };
  });
}

export async function deleteHoliday(store: DataStore, tenantId: string, actor: HrActor, id: string, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change the holiday calendar.');
  return store.transaction(async (transaction) => {
    const holiday = (await transaction.hr.holidays.findById(tenantId, id)) ?? notFound('That holiday');
    await transaction.hr.holidays.remove(tenantId, id);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.holiday.delete', entityType: 'holiday', entityId: id, meta, extra: { date: holiday.date } });
    return { removed: true };
  });
}

export async function createLeaveType(store: DataStore, tenantId: string, actor: HrActor, input: LeaveTypeInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change leave types.');
  return store.transaction(async (transaction) => {
    const type = await transaction.hr.leaveTypes.insert({ tenantId, ...input });
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.leave_type.create', entityType: 'leave_type', entityId: type.id, meta, extra: { code: type.code } });
    return leaveTypeView(type);
  });
}

export async function updateLeaveType(store: DataStore, tenantId: string, actor: HrActor, id: string, input: LeaveTypeInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change leave types.');
  return store.transaction(async (transaction) => {
    const type = (await transaction.hr.leaveTypes.update(tenantId, id, input)) ?? notFound('That leave type');
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.leave_type.update', entityType: 'leave_type', entityId: id, meta, extra: { code: type.code } });
    return leaveTypeView(type);
  });
}

export async function updateHrRules(store: DataStore, tenantId: string, actor: HrActor, input: HrRulesInput, meta: RequestMeta) {
  ensure(actor.hrManage, 'You cannot change attendance rules.');
  const values = {
    [HR_SETTINGS.outOfRadius]: input.outOfRadius,
    [HR_SETTINGS.shiftStart]: input.shiftStart,
    [HR_SETTINGS.shiftEnd]: input.shiftEnd,
    [HR_SETTINGS.lateGraceMinutes]: String(input.lateGraceMinutes),
    [HR_SETTINGS.weeklyOffs]: [...new Set(input.weeklyOffs)].sort().join(','),
    [HR_SETTINGS.defaultRadius]: String(input.defaultRadiusM),
  };
  return store.transaction(async (transaction) => {
    await transaction.settings.upsert(tenantId, values);
    await auditWrite(transaction, { tenantId, actorUserId: actor.userId, action: 'hr.rules.update', entityType: 'tenant', entityId: tenantId, meta, extra: values });
    return loadHrRules(transaction, tenantId);
  });
}
