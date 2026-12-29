import type { ReportColumn } from '@sipl/shared';

const BAD = /overdue|late|over boq|major|above limit|mismatch$|hold|rejected|lost/i;
const GOOD = /approved|within|^paid$|won|verified|active$|released|accepted|^matched/i;
const WAITING = /pending|waiting|in approval|submitted|due|part|draft|exception|negotiation/i;
const OPEN = /^(new|contacted|qualified|converted|open|issued|planned|in progress)$/i;
export const isNumeric = (column: ReportColumn) => column.type === 'money' || column.type === 'number' || column.type === 'percent';

export function StatusText({ value }: { value: string }) {
  const tone = BAD.test(value) ? 'is-bad' : GOOD.test(value) ? 'is-good' : WAITING.test(value) ? 'is-waiting' : OPEN.test(value) ? 'is-open' : '';
  return <span className={`status-pill report-status ${tone}`}>{value}</span>;
}
