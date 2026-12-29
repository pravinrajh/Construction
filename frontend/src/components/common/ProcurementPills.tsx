import {
  PO_STATUS_LABELS,
  PROCUREMENT_REVIEW_LABELS,
  RFQ_STATUS_LABELS,
  RFQ_VENDOR_STATUS_LABELS,
  type PoStatus,
  type ProcurementReviewStatus,
  type RfqStatus,
  type RfqVendorStatus,
} from '@sipl/shared';

type Tone = { color: string; background: string };
const GREY: Tone = { color: '#5f7485', background: '#eef2f5' };
const AMBER: Tone = { color: '#c46a00', background: '#fff1dc' };
const GREEN: Tone = { color: '#1f8a36', background: '#e3f6e5' };
const RED: Tone = { color: '#d1343a', background: '#fde6e7' };
const BLUE: Tone = { color: '#1d5fbf', background: '#e4efff' };
const MUTED: Tone = { color: '#7a8a99', background: '#f1f4f7' };

const PO: Record<PoStatus, Tone> = { DRAFT: GREY, PENDING_APPROVAL: AMBER, APPROVED: BLUE, RELEASED: GREEN, CANCELLED: MUTED };
const RFQ: Record<RfqStatus, Tone> = { DRAFT: GREY, ISSUED: AMBER, AWARDED: GREEN, CANCELLED: MUTED };
const RFQ_VENDOR: Record<RfqVendorStatus, Tone> = { INVITED: GREY, QUOTED: GREEN, DECLINED: MUTED };
const REVIEW: Record<ProcurementReviewStatus, Tone> = { NONE: MUTED, PENDING: AMBER, ACCEPTED: GREEN, SENT_BACK: RED, REJECTED: RED };

export function PoStatusPill({ status }: { status: PoStatus }) {
  return <span className="status-pill" style={PO[status]}>{PO_STATUS_LABELS[status]}</span>;
}

export function RfqStatusPill({ status }: { status: RfqStatus }) {
  return <span className="status-pill" style={RFQ[status]}>{RFQ_STATUS_LABELS[status]}</span>;
}

export function RfqVendorPill({ status }: { status: RfqVendorStatus }) {
  return <span className="package-tag" style={RFQ_VENDOR[status]}>{RFQ_VENDOR_STATUS_LABELS[status]}</span>;
}

export function ReviewStatusPill({ status }: { status: ProcurementReviewStatus }) {
  return <span className="package-tag" style={REVIEW[status]}>{PROCUREMENT_REVIEW_LABELS[status]}</span>;
}

export function L1Tag() {
  return <span className="l1-tag">L1</span>;
}
