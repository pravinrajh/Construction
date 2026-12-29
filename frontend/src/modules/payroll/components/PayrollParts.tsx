import { PAYROLL_STATUS_LABELS, type PayrollStatus } from '@sipl/shared';

export const MONEY = /^\d{1,10}(\.\d{1,2})?$/;
export const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "30000.00" as typed by a person: "30000". */
export const plain = (value: string) => String(Number(value));

const TONES: Record<PayrollStatus, string> = { DRAFT: '', SUBMITTED: 'is-waiting', APPROVED: 'is-good' };
export const PayrollPill = ({ status }: { status: PayrollStatus }) => <span className={`status-pill report-status ${TONES[status]}`}>{PAYROLL_STATUS_LABELS[status]}</span>;
