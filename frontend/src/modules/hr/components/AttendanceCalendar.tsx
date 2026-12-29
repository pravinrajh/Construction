import { DAY_STATUS_LABELS, WEEKDAY_LABELS, type AttendanceMonth, type DayAttendance, type DayStatus, type MonthTotals } from '@sipl/shared';
import { Button, Skeleton } from 'antd';
import { DayStatusPill } from '@/components/common/HrPills';
import { todayIso } from '@/modules/leads/format';

type Tone = 'good' | 'work' | 'bad' | 'warn' | 'leave' | 'off' | 'none';
const TONES: Record<DayStatus, Tone> = {
  PRESENT: 'good',
  IN_PROGRESS: 'work',
  MISSED_OUT: 'warn',
  PENDING_REVIEW: 'warn',
  ON_LEAVE: 'leave',
  HOLIDAY: 'off',
  WEEKLY_OFF: 'off',
  ABSENT: 'bad',
  NOT_MARKED: 'none',
  UPCOMING: 'none',
  NOT_EMPLOYED: 'none',
};

const longDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function cellText(day: DayAttendance): string {
  if (day.status === 'UPCOMING' || day.status === 'NOT_EMPLOYED' || day.status === 'NOT_MARKED') return '';
  if (day.status === 'WEEKLY_OFF') return 'Off';
  if (day.status === 'HOLIDAY') return day.holiday ?? 'Holiday';
  if (day.status === 'ON_LEAVE') return day.leave ? `${day.leave.code} leave` : 'Leave';
  if (day.status === 'MISSED_OUT') return 'No punch-out';
  if (day.status === 'PENDING_REVIEW') return 'In review';
  return day.firstIn ?? DAY_STATUS_LABELS[day.status];
}

export function MonthTotalsStrip({ totals }: { totals: MonthTotals }) {
  const items: [label: string, value: number, tone: Tone][] = [
    ['Present', totals.present, 'good'],
    ['Late', totals.late, 'warn'],
    ['Absent', totals.absent, 'bad'],
    ['Leave', totals.onLeave, 'leave'],
    ['Missed out', totals.missedOut, 'warn'],
    ['In review', totals.pendingReview, 'warn'],
    ['Hours', Math.round(totals.hours * 10) / 10, 'work'],
  ];
  return (
    <ul className="ws-totals">
      {items.map(([label, value, tone]) => (
        <li key={label} className={value > 0 ? `ws-tone-${tone}` : 'ws-tone-none'}>
          <strong>{value}</strong>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

/** Month at a glance. Choosing a day shows its times, and lets the employee ask HR to correct it. */
export function AttendanceCalendar({
  data,
  selected,
  pendingDates,
  onSelect,
  onFix,
}: {
  data: AttendanceMonth | null;
  selected: string | null;
  /** Days that already have a correction waiting with HR. */
  pendingDates: string[];
  onSelect: (date: string) => void;
  onFix: (date: string) => void;
}) {
  if (!data) return <Skeleton active paragraph={{ rows: 7 }} />;
  const today = todayIso();
  const blanks = data.days[0] ? new Date(`${data.days[0].date}T00:00:00Z`).getUTCDay() : 0;
  const day = data.days.find((item) => item.date === selected);
  const notes = day
    ? [
        day.holiday,
        day.lateByMinutes > 0 ? `${day.lateByMinutes} min late` : null,
        day.regularised ? 'Corrected by HR' : null,
        day.sites.length ? `Site: ${day.sites.join(', ')}` : null,
      ].filter(Boolean)
    : [];
  return (
    <>
      <div className="ws-calendar">
        {WEEKDAY_LABELS.map((name) => (
          <span key={name} className="ws-weekday">
            {name.slice(0, 3)}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, index) => (
          <span key={index} />
        ))}
        {data.days.map((item) => {
          const inactive = item.status === 'UPCOMING' || item.status === 'NOT_EMPLOYED';
          return (
            <button
              key={item.date}
              type="button"
              disabled={inactive}
              className={`ws-day ws-tone-${TONES[item.status]}${item.date === today ? ' is-today' : ''}`}
              aria-pressed={item.date === selected}
              aria-label={`${longDate(item.date)}${inactive ? '' : `, ${DAY_STATUS_LABELS[item.status]}`}${item.late ? ', late' : ''}`}
              onClick={() => onSelect(item.date)}
            >
              <strong>{Number(item.date.slice(8))}</strong>
              <span>{cellText(item)}</span>
              {item.late ? <i title="Late" /> : null}
            </button>
          );
        })}
      </div>
      <ul className="ws-legend">
        <li className="ws-tone-good">Present</li>
        <li className="ws-tone-bad">Absent</li>
        <li className="ws-tone-leave">Leave</li>
        <li className="ws-tone-warn">Needs attention or late</li>
        <li className="ws-tone-off">Off or holiday</li>
      </ul>
      <div className="ws-day-detail" aria-live="polite">
        {day ? (
          <>
            <div>
              <strong>{longDate(day.date)}</strong>
              {notes.length ? <span>{notes.join(' · ')}</span> : null}
            </div>
            <DayStatusPill status={day.status} late={day.late} leave={day.leave} />
            {day.firstIn || day.lastOut ? (
              <span>
                {day.firstIn ?? '—'} to {day.lastOut ?? '—'}
                {day.hours === null ? '' : ` · ${day.hours.toFixed(2)} h`}
              </span>
            ) : null}
            {pendingDates.includes(day.date) ? (
              <span>Correction is with HR</span>
            ) : day.status === 'ABSENT' || day.status === 'MISSED_OUT' ? (
              <Button type="primary" onClick={() => onFix(day.date)}>
                Correct this day
              </Button>
            ) : null}
          </>
        ) : (
          <span>Choose a day to see its details.</span>
        )}
      </div>
    </>
  );
}
