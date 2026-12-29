import { CalendarOutlined, EditOutlined, EnvironmentOutlined, LoadingOutlined, LoginOutlined, LogoutOutlined } from '@ant-design/icons';
import type { AttendanceMonth, LeaveRequestView, MyWorkspace } from '@sipl/shared';
import { Alert, Button, Card, Empty, Form, Input, Segmented, Select, Skeleton, Table, Tabs, message } from 'antd';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PageTitle } from '@/components/common/BdPills';
import { AssignmentPill, DayStatusPill, PunchPill, RequestPill } from '@/components/common/HrPills';
import { DocumentsCard } from '@/modules/documents/components/DocumentsCard';
import { MyPayslipsCard } from '@/modules/payroll/components/MyPayslipsCard';
import { readApiError } from '@/modules/auth/services/auth-api';
import { initialsOf, toneOf } from '@/modules/leads/components/LeadPills';
import { formatDisplayDate, todayIso } from '@/modules/leads/format';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { AttendanceCalendar, MonthTotalsStrip } from '@/modules/hr/components/AttendanceCalendar';
import { AttendanceMonthView, LeaveModal, MonthSwitch, SimpleFormModal, days, monthOf } from '@/modules/hr/components/HrWidgets';
import { applyLeave, cancelLeave, cancelRegularisation, decideLeave, fetchMe, fetchMyMonth, punch, requestRegularisation, requestSite } from '@/modules/hr/services/hr-api';

type Profile = Exclude<MyWorkspace, { employee: null }>;

function locate(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share its location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, (error) => reject(new Error(error.code === error.PERMISSION_DENIED ? 'Location access is blocked. Allow it for this site and try again.' : 'Could not read your location. Try again outdoors or with Wi-Fi on.')), {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 0,
    });
  });
}

function greeting(): string {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** Current time, and how long the person has been at work since their last punch-in. */
function Clock({ workingSince, children }: { workingSince: string | null; children: ReactNode }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(timer);
  }, []);
  const minutes = workingSince ? Math.max(0, Math.floor((now.getTime() - Date.parse(workingSince)) / 60_000)) : 0;
  return (
    <div className="ws-clock">
      <strong>{now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</strong>
      <div>
        <span>{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <span className="ws-clock-status">
          {children}
          {workingSince ? `for ${Math.floor(minutes / 60)} h ${minutes % 60} min` : null}
        </span>
      </div>
    </div>
  );
}

function LeaveList({
  rows,
  showEmployee = false,
  onCancel,
  onDecide,
}: {
  rows: LeaveRequestView[];
  showEmployee?: boolean;
  onCancel?: (leave: LeaveRequestView) => void;
  onDecide?: (leave: LeaveRequestView, decision: 'APPROVE' | 'REJECT') => void;
}) {
  if (rows.length === 0) return <span className="lead-empty">No leave requests yet.</span>;
  return (
    <ul className="ws-list">
      {rows.map((row) => (
        <li key={row.id}>
          <span className="ws-list-text">
            <strong>
              {showEmployee && row.employee ? `${row.employee.name} · ` : ''}
              {row.leaveType?.name ?? 'Leave'} · {days(row.days)} day{row.days === 1 ? '' : 's'}
            </strong>
            <span>
              {formatDisplayDate(row.fromDate)}
              {row.toDate !== row.fromDate ? ` to ${formatDisplayDate(row.toDate)}` : ''}
              {row.halfDay ? ' (half day)' : ''}
            </span>
            <span>{row.reason}</span>
            {row.decidedBy ? (
              <span>
                {row.decidedBy.name}
                {row.remarks ? `: ${row.remarks}` : ''}
              </span>
            ) : null}
            <small>{row.code}</small>
          </span>
          <span className="ws-list-side">
            {onDecide && row.can.decide ? (
              <>
                <Button type="primary" onClick={() => onDecide(row, 'APPROVE')}>
                  Approve
                </Button>
                <Button danger onClick={() => onDecide(row, 'REJECT')}>
                  Reject
                </Button>
              </>
            ) : (
              <RequestPill status={row.status} />
            )}
            {onCancel && row.can.cancel ? (
              <Button size="small" onClick={() => onCancel(row)}>
                Cancel
              </Button>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Employee self-service: punch, attendance, leave and site access (BRD 5.3, 5.4 and 15). */
export function MyWorkspacePage() {
  const [me, setMe] = useState<MyWorkspace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    void fetchMe()
      .then(setMe)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load your workspace.')));
  }, []);
  useEffect(reload, [reload]);

  if (error) return <Alert type="error" showIcon title={error} />;
  if (!me) return <Skeleton active paragraph={{ rows: 10 }} />;
  if (!me.employee) {
    return (
      <div className="space-y-4">
        <PageTitle title="My workspace" subtitle="Attendance, leave and site access." />
        <Card>
          <Empty description="Your login is not linked to an employee profile yet. Ask HR to link it, then punch in from here." />
        </Card>
      </div>
    );
  }
  return <Workspace me={me} onChange={setMe} reload={reload} />;
}

function Workspace({ me, onChange, reload }: { me: Profile; onChange: (next: MyWorkspace) => void; reload: () => void }) {
  const { employee, today } = me;
  const [siteId, setSiteId] = useState<string | undefined>(me.punchSites[0]?.id);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [monthData, setMonthData] = useState<AttendanceMonth | null>(null);
  const [monthError, setMonthError] = useState<string | null>(null);
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const [selectedDay, setSelectedDay] = useState<string | null>(todayIso());
  const [fixDate, setFixDate] = useState<string | null>(null);
  const [modal, setModal] = useState<'leave' | 'regularise' | 'site' | null>(null);
  const [prompt, setPrompt] = useState<{ kind: 'CANCEL_LEAVE' | 'APPROVE' | 'REJECT'; leave: LeaveRequestView } | null>(null);

  useEffect(() => {
    if (!siteId || !me.punchSites.some((site) => site.id === siteId)) setSiteId(me.punchSites[0]?.id);
  }, [me.punchSites, siteId]);
  useEffect(() => {
    let active = true;
    setMonthData(null);
    setMonthError(null);
    void fetchMyMonth(month)
      .then((next) => {
        if (active) setMonthData(next);
      })
      .catch((reason: unknown) => {
        if (active) setMonthError(readApiError(reason, 'Unable to load this month.'));
      });
    return () => {
      active = false;
    };
  }, [month, me]);

  const site = me.punchSites.find((item) => item.id === siteId);
  const type = today.punchedIn ? 'OUT' : 'IN';
  const doPunch = async () => {
    if (!siteId) return;
    setBusy(true);
    try {
      const position = await locate();
      const result = await punch({
        siteId,
        type,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracyM: Math.round(position.coords.accuracy),
        note: note.trim() || null,
      });
      onChange(result.me);
      setNote('');
      if (result.punch.status === 'EXCEPTION') {
        void message.warning(`Punch recorded for HR review: ${result.punch.exceptionReason ?? ''}`);
      } else {
        void message.success(`Punched ${type === 'IN' ? 'in' : 'out'} at ${result.punch.time} (${result.punch.distanceM} m from site).`);
      }
    } catch (reason) {
      void message.error(reason instanceof Error && !('isAxiosError' in reason) ? reason.message : readApiError(reason, 'Unable to punch.'));
    } finally {
      setBusy(false);
    }
  };

  const pendingTeam = me.team.pendingLeave;
  const lastIn = today.punches.filter((row) => row.type === 'IN').sort((a, b) => b.punchedAt.localeCompare(a.punchedAt))[0];
  const openCorrection = (date: string | null) => {
    setFixDate(date);
    setModal('regularise');
  };

  return (
    <div className="lead-column">
      <section className="ws-hero">
        <div className="ws-hero-main">
          <p className="ws-hero-role">{[employee.code, employee.designation, employee.department].filter(Boolean).join(' · ')}</p>
          <h1>
            {greeting()}, {employee.name}
          </h1>
          {employee.manager ? <p className="ws-hero-role">Reports to {employee.manager.name}</p> : null}
          <Clock workingSince={today.punchedIn ? (lastIn?.punchedAt ?? null) : null}>
            <DayStatusPill status={today.status} late={today.late} leave={today.leave} />
          </Clock>
          <dl className="ws-hero-times">
            <div>
              <dt>First in</dt>
              <dd>{today.firstIn ?? '—'}</dd>
            </div>
            <div>
              <dt>Last out</dt>
              <dd>{today.lastOut ?? '—'}</dd>
            </div>
            <div>
              <dt>Hours today</dt>
              <dd>{today.hours ?? '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="ws-punch">
          {me.punchSites.length === 0 ? (
            <>
              <h2>No site for today</h2>
              <p>You need a site before you can punch in. Ask HR for access and punching opens once it is approved.</p>
              <Button type="primary" size="large" block icon={<EnvironmentOutlined />} onClick={() => setModal('site')}>
                Request site access
              </Button>
            </>
          ) : (
            <>
              <h2>{type === 'IN' ? 'Start your day' : 'Finish your day'}</h2>
              <label htmlFor="punch-site">Where are you working?</label>
              <Select
                id="punch-site"
                size="large"
                value={siteId}
                onChange={setSiteId}
                options={me.punchSites.map((site) => ({ value: site.id, label: `${site.name}${site.mapped ? '' : ' (location not set)'}` }))}
              />
              <label htmlFor="punch-note">Note for HR (optional)</label>
              <Input id="punch-note" size="large" placeholder="For example: client meeting off-site" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
              <button type="button" className={`ws-punch-button${type === 'OUT' ? ' is-out' : ''}`} disabled={busy || !siteId || today.status === 'NOT_EMPLOYED'} onClick={() => void doPunch()}>
                {busy ? <LoadingOutlined /> : type === 'IN' ? <LoginOutlined /> : <LogoutOutlined />}
                {busy ? 'Checking your location…' : type === 'IN' ? 'Punch in' : 'Punch out'}
              </button>
              <p>
                <EnvironmentOutlined /> {site?.mapped ? `Be within ${site.radiusM} m of the site. Punches from farther away may need HR review.` : 'Your location is recorded with the punch.'}
              </p>
            </>
          )}
        </div>
      </section>

      {pendingTeam.length > 0 ? (
        <Card title={`Waiting for your approval (${pendingTeam.length})`}>
          <LeaveList rows={pendingTeam} showEmployee onDecide={(leave, decision) => setPrompt({ kind: decision, leave })} />
        </Card>
      ) : null}

      <div className="ws-actions">
        <button type="button" className="ws-tone-leave" onClick={() => setModal('leave')}>
          <CalendarOutlined />
          <span>
            <strong>Apply leave</strong>
            <small>Plan a day off or a half day</small>
          </span>
        </button>
        <button type="button" className="ws-tone-warn" onClick={() => openCorrection(null)}>
          <EditOutlined />
          <span>
            <strong>Correct attendance</strong>
            <small>Forgot to punch? Send the times to HR</small>
          </span>
        </button>
        <button type="button" className="ws-tone-work" onClick={() => setModal('site')}>
          <EnvironmentOutlined />
          <span>
            <strong>Request site access</strong>
            <small>Work from another site</small>
          </span>
        </button>
      </div>

      <div className="detail-grid">
        <div className="lead-column">
          <Card title="Attendance" extra={<MonthSwitch month={month} onChange={setMonth} />}>
            {monthError ? <Alert type="error" showIcon title={monthError} /> : null}
            {monthData ? <MonthTotalsStrip totals={monthData.totals} /> : null}
            <div className="ws-view-switch">
              <Segmented<'calendar' | 'list'>
                value={view}
                onChange={setView}
                options={[
                  { value: 'calendar', label: 'Calendar' },
                  { value: 'list', label: 'Daily list' },
                ]}
              />
            </div>
            {monthError ? null : view === 'calendar' ? (
              <AttendanceCalendar
                data={monthData}
                selected={selectedDay}
                pendingDates={me.regularisations.filter((row) => row.status === 'PENDING').map((row) => row.workDate)}
                onSelect={setSelectedDay}
                onFix={openCorrection}
              />
            ) : (
              <AttendanceMonthView data={monthData} showTotals={false} />
            )}
          </Card>

          {today.punches.length > 0 ? (
            <Card title="Today's punches">
              <ul className="ws-list">
                {today.punches.map((row) => (
                  <li key={row.id}>
                    <span className={`ws-list-icon ${row.type === 'IN' ? 'ws-tone-good' : 'ws-tone-work'}`}>{row.type === 'IN' ? <LoginOutlined /> : <LogoutOutlined />}</span>
                    <span className="ws-list-text">
                      <strong>
                        {row.type === 'IN' ? 'Punched in' : 'Punched out'} at {row.time}
                      </strong>
                      <span>{[row.site?.name, row.distanceM === null ? null : `${row.distanceM} m from site`, row.exceptionReason].filter(Boolean).join(' · ')}</span>
                    </span>
                    <PunchPill status={row.status} />
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="lead-column">
          <Card title="Leave balance">
            {me.leaveBalances.length === 0 ? <span className="lead-empty">No leave types are set up yet.</span> : null}
            <ul className="ws-balances">
              {me.leaveBalances.map((balance) => (
                <li key={balance.leaveType.id}>
                  <div>
                    <strong>{balance.leaveType.name}</strong>
                    <span>{balance.unlimited ? 'No limit' : `${days(balance.available ?? 0)} of ${days(balance.entitlement)} left`}</span>
                  </div>
                  {balance.unlimited ? null : (
                    <span className="ws-meter" aria-hidden="true">
                      <span style={{ width: `${balance.entitlement > 0 ? Math.min(100, Math.max(0, ((balance.available ?? 0) / balance.entitlement) * 100)) : 0}%` }} />
                    </span>
                  )}
                  <small>
                    {days(balance.taken)} taken{balance.pending > 0 ? ` · ${days(balance.pending)} waiting for approval` : ''}
                  </small>
                </li>
              ))}
            </ul>
          </Card>

          <Card title="My requests">
            <Tabs
              size="small"
              className="lead-history"
              items={[
                {
                  key: 'leave',
                  label: `Leave (${me.leaveRequests.length})`,
                  children: <LeaveList rows={me.leaveRequests} onCancel={(leave) => setPrompt({ kind: 'CANCEL_LEAVE', leave })} />,
                },
                {
                  key: 'corrections',
                  label: `Corrections (${me.regularisations.length})`,
                  children:
                    me.regularisations.length === 0 ? (
                      <span className="lead-empty">No attendance corrections yet.</span>
                    ) : (
                      <ul className="ws-list">
                        {me.regularisations.map((row) => (
                          <li key={row.id}>
                            <span className="ws-list-text">
                              <strong>
                                {formatDisplayDate(row.workDate)} · {row.inTime} to {row.outTime}
                              </strong>
                              <span>{row.reason}</span>
                              {row.remarks ? <span>HR: {row.remarks}</span> : null}
                            </span>
                            <span className="ws-list-side">
                              <RequestPill status={row.status} />
                              {row.can.cancel ? (
                                <Button size="small" onClick={() => void cancelRegularisation(row.id).then(onChange).catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to cancel.')))}>
                                  Cancel
                                </Button>
                              ) : null}
                            </span>
                          </li>
                        ))}
                      </ul>
                    ),
                },
              ]}
            />
          </Card>

          <MyPayslipsCard />
          <DocumentsCard entity="EMPLOYEE" entityId={employee.id} title="My documents" />

          <Card title="My sites">
            {me.assignments.length === 0 ? <span className="lead-empty">No sites yet.</span> : null}
            <ul className="ws-list">
              {me.assignments.map((row) => (
                <li key={row.id}>
                  <span className="ws-list-text">
                    <strong>{row.site?.name ?? '—'}</strong>
                    <span>
                      From {formatDisplayDate(row.validFrom)}
                      {row.validTo ? ` to ${formatDisplayDate(row.validTo)}` : ''}
                    </span>
                    {(row.remarks ?? row.reason) ? <span>{row.remarks ?? row.reason}</span> : null}
                  </span>
                  <AssignmentPill assignment={row} />
                </li>
              ))}
            </ul>
          </Card>

          {me.team.reports.length > 0 ? (
            <Card title={`My team (${me.team.reports.length})`}>
              <ul className="ws-list">
                {me.team.reports.map((report) => {
                  const tone = toneOf(report.name);
                  return (
                    <li key={report.id}>
                      <span className="client-avatar" style={{ color: tone.color, background: tone.bg }} aria-hidden="true">
                        {initialsOf(report.name)}
                      </span>
                      <span className="ws-list-text">
                        <strong>{report.name}</strong>
                        <span>{report.code}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      <LeaveModal open={modal === 'leave'} leaveTypes={me.leaveTypes} onClose={() => setModal(null)} onSubmit={async (input) => {
        const created = await applyLeave(input);
        void message.success(`${created.code} submitted for ${days(created.days)} day(s).`);
        reload();
      }} />
      <SimpleFormModal<{ workDate: string; siteId?: string; inTime: string; outTime: string; reason: string }>
        open={modal === 'regularise'}
        title="Correct attendance"
        okText="Send to HR"
        onClose={() => setModal(null)}
        onSubmit={async (values) => {
          await requestRegularisation({ ...values, siteId: values.siteId ?? null, reason: values.reason.trim() });
          void message.success('Sent to HR for approval.');
          reload();
        }}
      >
        <Form.Item name="workDate" label="Date" initialValue={fixDate ?? undefined} rules={[{ required: true, message: 'Choose the date.' }]}>
          <Input type="date" max={todayIso()} />
        </Form.Item>
        <Form.Item name="siteId" label="Site (optional)">
          <Select allowClear options={me.assignments.filter((row) => row.status !== 'REQUESTED' && row.status !== 'REJECTED' && row.site).map((row) => ({ value: row.site!.id, label: `${row.site!.code} · ${row.site!.name}` }))} />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-2">
          <Form.Item name="inTime" label="In time" rules={[{ required: true, message: 'Enter the in time.' }]}>
            <Input type="time" />
          </Form.Item>
          <Form.Item name="outTime" label="Out time" rules={[{ required: true, message: 'Enter the out time.' }]}>
            <Input type="time" />
          </Form.Item>
        </div>
        <Form.Item name="reason" label="What happened?" rules={[{ required: true, min: 3, message: 'Explain briefly.' }]}>
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </SimpleFormModal>
      <SimpleFormModal<{ siteId: string; validFrom: string; validTo?: string; reason: string }>
        open={modal === 'site'}
        title="Request access to a site"
        okText="Send request"
        onClose={() => setModal(null)}
        onSubmit={async (values) => {
          await requestSite({ siteId: values.siteId, validFrom: values.validFrom, validTo: values.validTo || null, reason: values.reason.trim() });
          void message.success('Request sent to HR.');
          reload();
        }}
      >
        <Form.Item name="siteId" label="Site" rules={[{ required: true, message: 'Choose a site.' }]}>
          <Select showSearch optionFilterProp="label" options={me.requestableSites.map((site) => ({ value: site.id, label: `${site.code} · ${site.name}` }))} />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-2">
          <Form.Item name="validFrom" label="From" initialValue={todayIso()} rules={[{ required: true, message: 'Enter the start date.' }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="validTo" label="To (optional)">
            <Input type="date" />
          </Form.Item>
        </div>
        <Form.Item name="reason" label="Why do you need it?" rules={[{ required: true, min: 3, message: 'Give a reason.' }]}>
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </SimpleFormModal>
      <RemarksModal
        open={prompt !== null}
        title={prompt?.kind === 'CANCEL_LEAVE' ? `Cancel ${prompt.leave.code}` : prompt?.kind === 'APPROVE' ? `Approve ${prompt?.leave.code}` : `Reject ${prompt?.leave.code ?? ''}`}
        okText={prompt?.kind === 'APPROVE' ? 'Approve' : prompt?.kind === 'REJECT' ? 'Reject' : 'Cancel leave'}
        danger={prompt?.kind !== 'APPROVE'}
        required={prompt?.kind !== 'APPROVE'}
        label={prompt?.kind === 'CANCEL_LEAVE' ? 'Reason' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={async (remarks) => {
          if (!prompt) return;
          if (prompt.kind === 'CANCEL_LEAVE') await cancelLeave(prompt.leave.id, remarks ?? '');
          else await decideLeave(prompt.leave.id, { decision: prompt.kind, remarks });
          void message.success('Saved.');
          reload();
        }}
      />
    </div>
  );
}

export function LeaveTable({
  rows,
  showEmployee = false,
  empty = 'No leave requests yet.',
  onCancel,
  onDecide,
}: {
  rows: LeaveRequestView[];
  showEmployee?: boolean;
  empty?: string;
  onCancel?: (leave: LeaveRequestView) => void;
  onDecide?: (leave: LeaveRequestView, decision: 'APPROVE' | 'REJECT') => void;
}) {
  return (
    <Table
      size="small"
      rowKey="id"
      pagination={rows.length > 10 ? { pageSize: 10 } : false}
      dataSource={rows}
      locale={{ emptyText: empty }}
      scroll={{ x: 760 }}
      columns={[
        { title: 'Request', key: 'code', width: 150, render: (_v, row) => <span className="lead-code">{row.code}</span> },
        ...(showEmployee ? [{ title: 'Employee', key: 'employee', render: (_v: unknown, row: LeaveRequestView) => (row.employee ? `${row.employee.code} · ${row.employee.name}` : '—') }] : []),
        { title: 'Type', key: 'type', width: 70, render: (_v, row) => row.leaveType?.code ?? '—' },
        {
          title: 'Dates',
          key: 'dates',
          render: (_v, row) => `${formatDisplayDate(row.fromDate)}${row.toDate !== row.fromDate ? ` – ${formatDisplayDate(row.toDate)}` : ''}${row.halfDay ? ' (half day)' : ''}`,
        },
        { title: 'Days', key: 'days', width: 60, align: 'right', render: (_v, row) => days(row.days) },
        { title: 'Reason', dataIndex: 'reason', ellipsis: true },
        {
          title: 'Status',
          key: 'status',
          width: 150,
          render: (_v, row) => (
            <span className="flex flex-col gap-1">
              <RequestPill status={row.status} />
              {row.decidedBy ? <span className="text-xs text-slate-500">by {row.decidedBy.name}{row.remarks ? `: ${row.remarks}` : ''}</span> : null}
            </span>
          ),
        },
        {
          title: '',
          key: 'actions',
          width: 170,
          render: (_v, row) => (
            <span className="flex gap-1">
              {onDecide && row.can.decide ? (
                <>
                  <Button size="small" type="primary" onClick={() => onDecide(row, 'APPROVE')}>
                    Approve
                  </Button>
                  <Button size="small" danger onClick={() => onDecide(row, 'REJECT')}>
                    Reject
                  </Button>
                </>
              ) : null}
              {onCancel && row.can.cancel ? (
                <Button size="small" onClick={() => onCancel(row)}>
                  Cancel
                </Button>
              ) : null}
            </span>
          ),
        },
      ]}
    />
  );
}
