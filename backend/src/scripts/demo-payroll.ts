/**
 * Payroll for last month: pay components, salaries, full attendance and an approved run.
 * The rates are examples only, not statutory advice. Skipped when the company already has pay components.
 */
import { addDays, localToday } from '../shared/utils/people.js';
import type { DemoLog, DemoUser } from './demo-data.js';

type Json = Record<string, any>;
const OFFICER = 'Payroll Officer';
const BASIC = [90000, 62000, 34000, 24000, 21000, 27000, 32000];

export async function populateDemoPayroll(users: { admin: DemoUser; manager: DemoUser; staff: DemoUser[] }, log: DemoLog = console.log): Promise<Json> {
  const { admin, manager, staff } = users;
  if (((await admin.call('/payroll/components')).components as Json[]).length > 0) {
    log('Payroll is already set up.');
    return { skipped: true };
  }
  log('Payroll for last month');

  // The manager prepares payroll and the owner approves it, so the two steps stay with different people.
  let { roles } = await admin.call('/settings/roles');
  if (!(roles as Json[]).some((role) => role.name === OFFICER)) ({ roles } = await admin.call('/settings/roles', 'POST', { name: OFFICER, permissions: ['payroll.manage'] }));
  const officer = (roles as Json[]).find((role) => role.name === OFFICER)!;
  const member = ((await admin.call('/settings/members')).members as Json[]).find((row) => row.user.id === manager.id)!;
  await admin.call(`/settings/members/${member.membershipId}/roles`, 'PUT', { roleIds: [...new Set([...(member.roles as Json[]).map((role) => role.id as string), officer.id as string])] });

  const component = async (code: string, body: Json) => {
    const { components } = await manager.call('/payroll/components', 'POST', { code, baseComponentId: null, maxAmount: null, defaultValue: '0', status: 'ACTIVE', ...body });
    return (components as Json[]).find((row) => row.code === code)!.id as string;
  };
  const basic = await component('BASIC', { name: 'Basic', kind: 'EARNING', method: 'FIXED', proRata: true, sortOrder: 10 });
  const hra = await component('HRA', { name: 'House rent allowance', kind: 'EARNING', method: 'PERCENT_OF_COMPONENT', baseComponentId: basic, defaultValue: '40', proRata: false, sortOrder: 20 });
  const travel = await component('TRAVEL', { name: 'Travel allowance', kind: 'EARNING', method: 'FIXED', defaultValue: '2000', proRata: true, sortOrder: 30 });
  const fund = await component('PF', { name: 'Provident fund (example rate)', kind: 'DEDUCTION', method: 'PERCENT_OF_COMPONENT', baseComponentId: basic, defaultValue: '12', maxAmount: '1800', proRata: false, sortOrder: 40 });

  const lastDay = addDays(`${localToday().slice(0, 7)}-01`, -1);
  const month = lastDay.slice(0, 7);
  const everyone = [admin, manager, ...staff];
  for (const [index, user] of everyone.entries()) {
    const self = (await user.call('/hr/me')).employee as Json | null;
    if (!self) continue;
    await (user === manager ? admin : manager).call(`/payroll/salaries/${self.id}`, 'PUT', {
      month,
      lines: [
        { componentId: basic, value: String(BASIC[index % BASIC.length]) }, { componentId: hra, value: '40' }, { componentId: travel, value: '2000' }, { componentId: fund, value: '12' },
      ],
    });
    // Fill the days with no entry yet. Weekly offs, leave and days already entered are refused, which is fine here.
    for (let date = `${month}-01`; date <= lastDay; date = addDays(date, 1)) {
      if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0 || (index * 5 + Number(date.slice(8))) % 23 === 7) continue; // Sundays and a few absences
      try {
        const request = await user.call('/hr/me/regularisations', 'POST', { workDate: date, inTime: '08:58', outTime: '18:10', reason: 'Entered from the office register.' });
        await (user === admin ? manager : admin).call(`/hr/regularisations/${request.id}/decision`, 'POST', { decision: 'APPROVE', remarks: null });
      } catch {
        // Already entered, on leave or not yet joined.
      }
    }
  }

  let detail = await manager.call('/payroll/runs', 'POST', { month });
  const slip = (detail.payslips as Json[]).at(-1);
  if (slip) detail = await manager.call(`/payroll/payslips/${slip.id}/adjustments`, 'PUT', { adjustments: [{ kind: 'EARNING', label: 'Site incentive', amount: '1500' }] });
  if ((detail.problems as string[]).length > 0) {
    log(`  Left as a draft: ${(detail.problems as string[]).join(' ')}`);
    return { month, status: 'DRAFT', employees: detail.payslips.length };
  }
  await manager.call(`/payroll/runs/${detail.run.id}/submit`, 'POST');
  const done = await admin.call(`/payroll/runs/${detail.run.id}/decision`, 'POST', { decision: 'APPROVE', remarks: null });
  return { month, status: done.run.status as string, employees: done.payslips.length as number, net: done.run.net as string };
}
