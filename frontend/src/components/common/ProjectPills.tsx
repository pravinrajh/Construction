import { PROJECT_ROLE_LABELS, PROJECT_STATUS_LABELS, type ProjectRole, type ProjectStatus, type RiskLevel } from '@sipl/shared';

const STATUS_TONES: Record<ProjectStatus, { color: string; bg: string }> = {
  DRAFT: { color: '#5f7485', bg: '#eef2f5' },
  PENDING_PM_APPROVAL: { color: '#c46a00', bg: '#fff1dc' },
  PENDING_PH_APPROVAL: { color: '#c46a00', bg: '#fff1dc' },
  ACTIVE: { color: '#1f8a36', bg: '#e3f6e5' },
  ON_HOLD: { color: '#7a3fd1', bg: '#f1e9fd' },
  COMPLETED: { color: '#1a56c4', bg: '#e6f0fd' },
  CLOSED: { color: '#0f2a3d', bg: '#e4ebf2' },
};

const RISK_TONES: Record<RiskLevel, { color: string; bg: string }> = {
  LOW: { color: '#1f8a36', bg: '#e3f6e5' },
  MEDIUM: { color: '#c46a00', bg: '#fff1dc' },
  HIGH: { color: '#d1343a', bg: '#fde6e7' },
  CRITICAL: { color: '#fff', bg: '#b4232a' },
};

export function ProjectStatusPill({ status }: { status: ProjectStatus }) {
  const tone = STATUS_TONES[status];
  return (
    <span className="status-pill" style={{ color: tone.color, background: tone.bg }}>
      {PROJECT_STATUS_LABELS[status]}
    </span>
  );
}

export function RiskPill({ level }: { level: RiskLevel }) {
  const tone = RISK_TONES[level];
  return (
    <span className="package-tag" style={{ color: tone.color, background: tone.bg }}>
      {level.charAt(0) + level.slice(1).toLowerCase()}
    </span>
  );
}

export function RoleTag({ role }: { role: ProjectRole }) {
  return <span className="role-tag">{PROJECT_ROLE_LABELS[role]}</span>;
}

export function ProgressBar({ value, delayed = false }: { value: number; delayed?: boolean }) {
  return (
    <span className="progress-line" title={`${value}%`}>
      <span className="progress-track">
        <span style={{ width: `${value}%`, background: delayed ? '#e5484d' : value === 100 ? '#27a844' : '#1f8fe0' }} />
      </span>
      <strong>{value}%</strong>
    </span>
  );
}
