import {
  DAY_STATUS_LABELS,
  EMPLOYEE_STATUS_LABELS,
  HR_REQUEST_LABELS,
  PUNCH_STATUS_LABELS,
  SITE_ASSIGNMENT_LABELS,
  type DayStatus,
  type EmployeeStatus,
  type HrRequestStatus,
  type PunchStatus,
  type SiteAssignmentStatus,
} from '@sipl/shared';

type Tone = { color: string; background: string };
const GREY: Tone = { color: '#5f7485', background: '#eef2f5' };
const AMBER: Tone = { color: '#c46a00', background: '#fff1dc' };
const GREEN: Tone = { color: '#1f8a36', background: '#e3f6e5' };
const RED: Tone = { color: '#d1343a', background: '#fde6e7' };
const BLUE: Tone = { color: '#1d5fbf', background: '#e4efff' };
const PURPLE: Tone = { color: '#6b3fb5', background: '#efe6fb' };
const MUTED: Tone = { color: '#7a8a99', background: '#f1f4f7' };

const DAY: Record<DayStatus, Tone> = {
  PRESENT: GREEN,
  IN_PROGRESS: BLUE,
  MISSED_OUT: AMBER,
  PENDING_REVIEW: AMBER,
  ON_LEAVE: PURPLE,
  HOLIDAY: MUTED,
  WEEKLY_OFF: MUTED,
  ABSENT: RED,
  NOT_MARKED: GREY,
  UPCOMING: MUTED,
  NOT_EMPLOYED: MUTED,
};
const EMPLOYEE: Record<EmployeeStatus, Tone> = { ACTIVE: GREEN, ON_NOTICE: AMBER, SEPARATED: MUTED };
const REQUEST: Record<HrRequestStatus, Tone> = { PENDING: AMBER, APPROVED: GREEN, REJECTED: RED, CANCELLED: MUTED };
const PUNCH: Record<PunchStatus, Tone> = { VALID: GREEN, EXCEPTION: AMBER, APPROVED: BLUE, REJECTED: RED };
const ASSIGNMENT: Record<SiteAssignmentStatus, Tone> = { REQUESTED: AMBER, ACTIVE: GREEN, REJECTED: RED, ENDED: MUTED };

export function DayStatusPill({ status, late, leave }: { status: DayStatus; late?: boolean; leave?: { code: string; halfDay: boolean } | null }) {
  const label = status === 'ON_LEAVE' && leave ? `${leave.code}${leave.halfDay ? ' (½)' : ''}` : DAY_STATUS_LABELS[status];
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className="status-pill" style={DAY[status]}>{label}</span>
      {late ? <span className="status-pill" style={AMBER}>Late</span> : null}
    </span>
  );
}

export function EmployeeStatusPill({ status }: { status: EmployeeStatus }) {
  return <span className="status-pill" style={EMPLOYEE[status]}>{EMPLOYEE_STATUS_LABELS[status]}</span>;
}

export function RequestPill({ status }: { status: HrRequestStatus }) {
  return <span className="status-pill" style={REQUEST[status]}>{HR_REQUEST_LABELS[status]}</span>;
}

export function PunchPill({ status }: { status: PunchStatus }) {
  return <span className="status-pill" style={PUNCH[status]}>{PUNCH_STATUS_LABELS[status]}</span>;
}

export function AssignmentPill({ assignment }: { assignment: { status: SiteAssignmentStatus; activeToday: boolean; validFrom: string } }) {
  const { status, activeToday } = assignment;
  const today = new Date().toISOString().slice(0, 10);
  let label = SITE_ASSIGNMENT_LABELS[status];
  let tone = ASSIGNMENT[status];
  if ((status === 'ACTIVE' || status === 'ENDED') && activeToday) {
    label = status === 'ENDED' ? 'Active · ends soon' : 'Active';
    tone = GREEN;
  } else if (status === 'ACTIVE' && assignment.validFrom > today) {
    label = 'Scheduled';
    tone = BLUE;
  } else if (status === 'ACTIVE') {
    label = 'Ended';
    tone = MUTED;
  }
  return <span className="status-pill" style={tone}>{label}</span>;
}
