import { PROJECT_ROLE_LABELS, PROJECT_STATUS_LABELS, type ProjectRole, type ProjectStatus } from '@sipl/shared';
import { OPPORTUNITY_STAGE_LABELS, TENDER_STATUS_LABELS, type ActivityEntry, type OpportunityStage, type TenderStatus } from '@sipl/shared';
import { formatInrWhole } from '@/modules/leads/format';

const stage = (value: string | undefined) => (value && value in OPPORTUNITY_STAGE_LABELS ? OPPORTUNITY_STAGE_LABELS[value as OpportunityStage] : value ?? '');
const status = (value: string | undefined) => (value && value in TENDER_STATUS_LABELS ? TENDER_STATUS_LABELS[value as TenderStatus] : value ?? '');

const role = (value: string | undefined) => (value && value in PROJECT_ROLE_LABELS ? PROJECT_ROLE_LABELS[value as ProjectRole] : value ?? '');
const projectStatus = (value: string | undefined) =>
  value && value in PROJECT_STATUS_LABELS ? PROJECT_STATUS_LABELS[value as ProjectStatus] : value ?? '';

/** Human sentence for an audit entry on an opportunity or tender. */
export function activityText(entry: ActivityEntry): string {
  const m = entry.metadata;
  switch (entry.action) {
    case 'opportunity.created':
      return `Opportunity ${m.code ?? ''} created from lead ${m.leadCode ?? ''}`;
    case 'opportunity.updated':
      return 'Opportunity details updated';
    case 'opportunity.reassigned':
      return 'Opportunity reassigned to a new owner';
    case 'opportunity.stage_changed':
      return `Stage changed from ${stage(m.fromStage)} to ${stage(m.toStage)}${m.tenderCode ? ` (tender ${m.tenderCode})` : ''}${m.lossReason ? `: ${m.lossReason}` : ''}`;
    case 'tender.created':
      return `Tender ${m.code ?? ''} created`;
    case 'tender.updated':
      return 'Tender details updated';
    case 'tender.status_changed':
      return `Status changed from ${status(m.fromStatus)} to ${status(m.toStatus)}`;
    case 'tender.won':
      return `WIN recorded${m.finalTotal ? ` on Final ${formatInrWhole(m.finalTotal)}` : ''}`;
    case 'tender.lost':
      return `LOSS recorded: ${m.lossReason ?? ''}`;
    case 'quotation.created':
      return `${m.label ?? 'Quotation'} created · ${formatInrWhole(m.total ?? null)}`;
    case 'quotation.updated':
      return `${m.label ?? 'Quotation'} edited · ${formatInrWhole(m.total ?? null)}`;
    case 'quotation.submitted':
      return `${m.label ?? 'Quotation'} submitted to client · ${formatInrWhole(m.total ?? null)}`;
    case 'tender.project_created':
      return `Project ${m.projectCode ?? ''} created from this WIN`;
    case 'project.created':
      return `Project ${m.code ?? ''} created from tender ${m.tenderCode ?? ''} · ${formatInrWhole(m.contractValue ?? null)}`;
    case 'project.updated':
      return m.fields ? `Details updated: ${m.fields}` : 'Details saved with no changes';
    case 'project.team_assigned':
      return `${role(m.role)} assigned`;
    case 'project.team_replaced':
      return `${role(m.role)} replaced`;
    case 'project.team_ended':
      return `${role(m.role)} assignment ended`;
    case 'project.submitted':
      return `Submitted for setup approval (round ${m.round ?? ''})`;
    case 'project.activated':
      return 'Activated (no setup approval configured)';
    case 'project.approved':
      return `${role(m.stage)} approved${m.nextStatus === 'ACTIVE' ? ' · project is active' : ''}`;
    case 'project.sent_back':
      return `${role(m.stage)} sent back: ${m.remarks ?? ''}`;
    case 'project.status_changed':
      return `Status ${projectStatus(m.fromStatus)} → ${projectStatus(m.toStatus)}${m.remarks ? `: ${m.remarks}` : ''}`;
    case 'milestone.created':
      return `Milestone added: ${m.name ?? ''}`;
    case 'milestone.updated':
      return `Milestone edited: ${m.name ?? ''}`;
    case 'milestone.deleted':
      return `Milestone deleted: ${m.name ?? ''}`;
    case 'milestone.progress':
      return `${m.name ?? 'Milestone'} progress ${m.fromProgress ?? 0}% → ${m.toProgress ?? 0}%`;
    case 'risk.raised':
      return `Risk raised: ${m.title ?? ''} (${(m.severity ?? '').toLowerCase()})`;
    case 'risk.updated':
      return `Risk updated: ${m.title ?? ''} · ${(m.status ?? '').toLowerCase()}`;
    default:
      return entry.action;
  }
}
