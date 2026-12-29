import { AppError } from '../../../shared/errors/app-error.js';
import type { DataStore } from '../../../shared/types/data-store.js';
import { isActiveAssignment } from '../../../shared/types/projects.js';
import { sumMoney } from '../../../shared/utils/decimal.js';
import { localToday } from '../../../shared/utils/people.js';
import { loadAll } from '../../receipts/services/receipts-shared.js';
import { REPORTS } from './report-definitions.js';
import type { ReportActor, ReportFilters } from './report-types.js';

async function visibleProjectIds(store: DataStore, tenantId: string, actor: ReportActor): Promise<string[] | null> {
  if (actor.readAll) {
    return null;
  }
  const today = localToday();
  const open = await store.projectTeam.listOpenForUser(tenantId, actor.userId);
  return [...new Set(open.filter((member) => isActiveAssignment(member, today)).map((member) => member.projectId))];
}

const present = ({ key, group, title, description, dateLabel, byProject }: (typeof REPORTS)[number]) => ({ key, group, title, description, dateLabel, byProject });

/** Reports this person may open, and the projects they can filter by. */
export async function reportCatalog(store: DataStore, tenantId: string, actor: ReportActor) {
  const visible = await visibleProjectIds(store, tenantId, actor);
  const projects = await loadAll((page, pageSize) => store.projects.list(tenantId, { q: null, status: null, visibleTo: null, page, pageSize }));
  // Accounts, purchase and stores teams work across projects, so they can filter by any of them.
  const all = visible === null || actor.accounts || actor.procurement || actor.storesAll;
  return {
    reports: REPORTS.filter((report) => report.allowed(actor)).map(present),
    projects: projects.filter((project) => all || visible.includes(project.id)).map((project) => ({ id: project.id, code: project.code, name: project.name })),
  };
}

export async function runReport(store: DataStore, tenantId: string, actor: ReportActor, key: string, filters: ReportFilters) {
  const report = REPORTS.find((item) => item.key === key);
  if (!report) {
    throw new AppError(404, 'REPORT_NOT_FOUND', 'That report does not exist.');
  }
  if (!report.allowed(actor)) {
    throw new AppError(403, 'PERMISSION_DENIED', 'You do not have access to this report.');
  }
  let visible: Promise<string[] | null> | null = null;
  const output = await report.run({
    store,
    tenantId,
    actor,
    today: localToday(),
    filters: { from: report.dateLabel ? filters.from : null, to: report.dateLabel ? filters.to : null, projectId: report.byProject ? filters.projectId : null },
    visibleProjects: () => (visible ??= visibleProjectIds(store, tenantId, actor)),
  });
  const totals = Object.fromEntries(
    output.columns
      .filter((column) => column.total)
      .map((column) => {
        const values = output.rows.map((row) => row[column.key]).filter((value): value is string | number => value !== null && value !== undefined);
        return [column.key, column.type === 'money' ? sumMoney(values.map(String)) : Math.round(values.reduce<number>((sum, value) => sum + Number(value), 0) * 100) / 100];
      }),
  );
  return { ...present(report), ...output, note: output.note ?? null, totals, generatedAt: new Date() };
}
