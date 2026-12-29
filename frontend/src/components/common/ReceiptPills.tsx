import {
  GRN_BILLING_LABELS,
  GRN_STATUS_LABELS,
  INSPECTION_LABELS,
  INVOICE_PAYMENT_LABELS,
  INVOICE_STATUS_LABELS,
  MATCH_LABELS,
  PAYMENT_STATUS_LABELS,
  RETURN_LABELS,
  type GrnBilling,
  type GrnStatus,
  type InspectionStatus,
  type InvoicePaymentStatus,
  type InvoiceStatus,
  type MatchStatus,
  type PaymentStatus,
  type ReturnStatus,
} from '@sipl/shared';

type Tone = { color: string; background: string };
const GREY: Tone = { color: '#5f7485', background: '#eef2f5' };
const AMBER: Tone = { color: '#c46a00', background: '#fff1dc' };
const GREEN: Tone = { color: '#1f8a36', background: '#e3f6e5' };
const RED: Tone = { color: '#d1343a', background: '#fde6e7' };
const BLUE: Tone = { color: '#1d5fbf', background: '#e4efff' };
const MUTED: Tone = { color: '#7a8a99', background: '#f1f4f7' };

const GRN: Record<GrnStatus, Tone> = { DRAFT: GREY, PENDING_APPROVAL: AMBER, APPROVED: GREEN, REJECTED: RED, CANCELLED: MUTED };
const INSPECTION: Record<InspectionStatus, Tone> = { PENDING: GREY, PASSED: GREEN, PARTIAL: AMBER, FAILED: RED };
const RETURN: Record<ReturnStatus, Tone> = { NONE: MUTED, PENDING: AMBER, RETURNED: BLUE, REPLACED: GREEN };
const INVOICE: Record<InvoiceStatus, Tone> = { DRAFT: GREY, SUBMITTED: BLUE, ON_HOLD: AMBER, VERIFIED: GREEN, REJECTED: RED, CANCELLED: MUTED };
const MATCH: Record<MatchStatus, Tone> = { PENDING: GREY, MATCHED: GREEN, MISMATCH: RED };
const PAYMENT: Record<PaymentStatus, Tone> = { REQUESTED: AMBER, APPROVED: BLUE, PAID: GREEN, REJECTED: RED, CANCELLED: MUTED };
const INVOICE_PAYMENT: Record<InvoicePaymentStatus, Tone> = { UNPAID: GREY, PART_PAID: AMBER, PAID: GREEN };

export function GrnStatusPill({ status }: { status: GrnStatus }) {
  return <span className="status-pill" style={GRN[status]}>{GRN_STATUS_LABELS[status]}</span>;
}

const BILLING: Record<GrnBilling, Tone> = { NONE: MUTED, NOT_INVOICED: AMBER, PART_INVOICED: BLUE, INVOICED: GREEN };

export function GrnBillingPill({ status }: { status: GrnBilling }) {
  return status === 'NONE' ? <span>—</span> : <span className="package-tag" style={BILLING[status]}>{GRN_BILLING_LABELS[status]}</span>;
}

export function InspectionPill({ status }: { status: InspectionStatus }) {
  return <span className="package-tag" style={INSPECTION[status]}>Inspection: {INSPECTION_LABELS[status]}</span>;
}

export function ReturnPill({ status }: { status: ReturnStatus }) {
  return status === 'NONE' ? null : <span className="package-tag" style={RETURN[status]}>{RETURN_LABELS[status]}</span>;
}

export function InvoiceStatusPill({ status }: { status: InvoiceStatus }) {
  return <span className="status-pill" style={INVOICE[status]}>{INVOICE_STATUS_LABELS[status]}</span>;
}

export function MatchPill({ status, cleared = false }: { status: MatchStatus; cleared?: boolean }) {
  if (status === 'MISMATCH' && cleared) {
    return <span className="package-tag" style={BLUE}>Mismatch cleared</span>;
  }
  return <span className="package-tag" style={MATCH[status]}>{MATCH_LABELS[status]}</span>;
}

export function PaymentStatusPill({ status }: { status: PaymentStatus }) {
  return <span className="status-pill" style={PAYMENT[status]}>{PAYMENT_STATUS_LABELS[status]}</span>;
}

export function InvoicePaymentPill({ status, overdue = false }: { status: InvoicePaymentStatus; overdue?: boolean }) {
  return (
    <span className="package-tag" style={overdue ? RED : INVOICE_PAYMENT[status]}>
      {INVOICE_PAYMENT_LABELS[status]}
      {overdue ? ' · overdue' : ''}
    </span>
  );
}
