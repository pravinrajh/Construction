import { INDENT_LINE_CLASS_LABELS, INDENT_STATUS_LABELS, VARIANCE_FLAG_LABELS, type IndentLineClass, type IndentStatus, type VarianceFlag } from '@sipl/shared';

const STATUS: Record<IndentStatus, { color: string; background: string }> = {
  DRAFT: { color: '#5f7485', background: '#eef2f5' },
  PENDING_APPROVAL: { color: '#c46a00', background: '#fff1dc' },
  APPROVED: { color: '#1f8a36', background: '#e3f6e5' },
  REJECTED: { color: '#d1343a', background: '#fde6e7' },
  CANCELLED: { color: '#7a8a99', background: '#f1f4f7' },
};
const FLAG: Record<VarianceFlag, { color: string; background: string }> = {
  NONE: { color: '#1f8a36', background: '#e3f6e5' },
  ABOVE_THRESHOLD: { color: '#c46a00', background: '#fff1dc' },
  MAJOR: { color: '#fff', background: '#b4232a' },
};
const CLASS: Record<IndentLineClass, { color: string; background: string }> = {
  WITHIN_BOQ: { color: '#1f8a36', background: '#e3f6e5' },
  EXCESS_QUANTITY: { color: '#c46a00', background: '#fff1dc' },
  NON_BOQ: { color: '#7a3fd1', background: '#f1e9fd' },
};

export function IndentStatusPill({ status }: { status: IndentStatus }) {
  return <span className="status-pill" style={STATUS[status]}>{INDENT_STATUS_LABELS[status]}</span>;
}

export function VarianceFlagPill({ flag }: { flag: VarianceFlag }) {
  return <span className="package-tag" style={FLAG[flag]}>{VARIANCE_FLAG_LABELS[flag]}</span>;
}

export function LineClassPill({ value }: { value: IndentLineClass }) {
  return <span className="package-tag" style={CLASS[value]}>{INDENT_LINE_CLASS_LABELS[value]}</span>;
}
