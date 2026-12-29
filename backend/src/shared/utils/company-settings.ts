/** Company-wide settings used by more than one module: document numbering and the approval SLA (BRD section 9). */

export const NUMBERING_SETTINGS = { prefix: 'document_prefix', digits: 'document_digits' } as const;
export const DEFAULT_NUMBERING = { prefix: 'SIPL', digits: 4 };
export const PREFIX_PATTERN = /^[A-Z0-9]{2,8}$/;

export function numberingOf(settings: Record<string, string>): { prefix: string; digits: number } {
  const prefix = settings[NUMBERING_SETTINGS.prefix] ?? '';
  const digits = Number(settings[NUMBERING_SETTINGS.digits]);
  return {
    prefix: PREFIX_PATTERN.test(prefix) ? prefix : DEFAULT_NUMBERING.prefix,
    digits: Number.isInteger(digits) && digits >= 3 && digits <= 6 ? digits : DEFAULT_NUMBERING.digits,
  };
}

export const SLA_SETTINGS = { hours: 'approval_sla_hours', days: 'sla_work_days', start: 'sla_work_start', end: 'sla_work_end' } as const;

export type SlaRules = {
  /** Working hours allowed for one approval step. */
  hours: number;
  /** Working days, 0 = Sunday. */
  days: number[];
  start: string;
  end: string;
};

/** BRD 9: Monday to Friday, 9 AM to 6 PM. The duration is not fixed by the BRD; two working days until configured. */
export const DEFAULT_SLA: SlaRules = { hours: 18, days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' };

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function parseDays(value: string): number[] {
  const parts = value.split(',').map((part) => part.trim()).filter(Boolean);
  return [...new Set(parts.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort();
}

export function slaRulesOf(settings: Record<string, string>): SlaRules {
  const hours = Number(settings[SLA_SETTINGS.hours]);
  const days = parseDays(settings[SLA_SETTINGS.days] ?? '');
  const start = settings[SLA_SETTINGS.start] ?? '';
  const end = settings[SLA_SETTINGS.end] ?? '';
  const validTimes = TIME_PATTERN.test(start) && TIME_PATTERN.test(end) && start < end;
  return {
    hours: Number.isFinite(hours) && hours > 0 ? hours : DEFAULT_SLA.hours,
    days: days.length > 0 ? days : DEFAULT_SLA.days,
    start: validTimes ? start : DEFAULT_SLA.start,
    end: validTimes ? end : DEFAULT_SLA.end,
  };
}

/** Working hours between two instants; the clock stops outside working hours, on off days and on holidays. */
export function workingHours(from: Date, to: Date, rules: SlaRules, holidays: ReadonlySet<string>): number {
  const at = (day: Date, time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).getTime();
  };
  const iso = (day: Date) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  let total = 0;
  for (let day = new Date(from.getFullYear(), from.getMonth(), from.getDate()); day <= to; day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1)) {
    if (rules.days.includes(day.getDay()) && !holidays.has(iso(day))) {
      total += Math.max(0, Math.min(to.getTime(), at(day, rules.end)) - Math.max(from.getTime(), at(day, rules.start)));
    }
  }
  return Math.round((total / 3_600_000) * 10) / 10;
}
