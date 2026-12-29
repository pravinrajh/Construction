import { BOQ_STATUS_LABELS, VENDOR_STATUS_LABELS, type BoqVersionStatus, type VendorStatus } from '@sipl/shared';

const VENDOR_TONES: Record<VendorStatus, { color: string; bg: string }> = {
  DRAFT: { color: '#5f7485', bg: '#eef2f5' },
  PENDING_APPROVAL: { color: '#c46a00', bg: '#fff1dc' },
  APPROVED: { color: '#1f8a36', bg: '#e3f6e5' },
  BLOCKED: { color: '#d1343a', bg: '#fde6e7' },
};

const BOQ_TONES: Record<BoqVersionStatus, { color: string; bg: string }> = {
  DRAFT: { color: '#5f7485', bg: '#eef2f5' },
  PENDING_APPROVAL: { color: '#c46a00', bg: '#fff1dc' },
  APPROVED: { color: '#1f8a36', bg: '#e3f6e5' },
  SUPERSEDED: { color: '#7a8a99', bg: '#f1f4f7' },
};

export function VendorStatusPill({ status }: { status: VendorStatus }) {
  const tone = VENDOR_TONES[status];
  return (
    <span className="status-pill" style={{ color: tone.color, background: tone.bg }}>
      {VENDOR_STATUS_LABELS[status]}
    </span>
  );
}

export function BoqStatusPill({ status }: { status: BoqVersionStatus }) {
  const tone = BOQ_TONES[status];
  return (
    <span className="status-pill" style={{ color: tone.color, background: tone.bg }}>
      {BOQ_STATUS_LABELS[status]}
    </span>
  );
}
