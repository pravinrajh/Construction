import { CheckOutlined, CloseOutlined, PauseOutlined } from '@ant-design/icons';
import { LEAD_STATUS_LABELS, type LeadStatus, type LeadStatusEventView } from '@sipl/shared';

const STEPS = ['NEW', 'CONTACTED', 'QUALIFIED', 'CONVERTED', 'WON'] as const satisfies readonly LeadStatus[];

/** Status times are full timestamps, so show the day in local time, as the history does. */
const localDay = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/** Assigned sits between New and Contacted. Lost, Unqualified and On hold are not steps, so they give -1. */
function stepOf(status: LeadStatus): number {
  return status === 'ASSIGNED' ? 0 : (STEPS as readonly LeadStatus[]).indexOf(status);
}

/** Where the lead is on the way from first contact to a win. A stopped lead keeps the last step it reached. */
export function LeadProgress({ status, events }: { status: LeadStatus; events: LeadStatusEventView[] }) {
  const stopped = stepOf(status) === -1;
  const newestFirst = [...events].sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  const lastStep = newestFirst.flatMap((event) => [event.toStatus, event.fromStatus]).find((item) => item && stepOf(item) >= 0);
  const current = stopped ? stepOf(lastStep ?? 'NEW') : stepOf(status);
  const stopTone = status === 'ON_HOLD' ? 'is-hold' : 'is-stopped';

  return (
    <ol className="lead-progress" aria-label="Lead progress">
      {STEPS.map((step, index) => {
        const isCurrent = index === current;
        const done = index < current || (isCurrent && status === 'WON');
        const reachedAt = index <= current ? newestFirst.find((event) => event.toStatus === step)?.changedAt : undefined;
        const state = isCurrent && stopped ? stopTone : done ? 'is-done' : isCurrent ? 'is-current' : '';
        return (
          <li key={step} className={state} aria-current={isCurrent ? 'step' : undefined}>
            <span className="lead-progress-dot">
              {isCurrent && stopped ? status === 'ON_HOLD' ? <PauseOutlined /> : <CloseOutlined /> : done ? <CheckOutlined /> : index + 1}
            </span>
            <span className="lead-progress-text">
              <strong>{isCurrent && (stopped || status === 'ASSIGNED') ? LEAD_STATUS_LABELS[status] : LEAD_STATUS_LABELS[step]}</strong>
              {reachedAt && !(isCurrent && stopped) ? <small>{localDay.format(new Date(reachedAt))}</small> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
