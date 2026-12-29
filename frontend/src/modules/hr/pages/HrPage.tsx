import { AlertOutlined, CalendarOutlined, EnvironmentOutlined, PlusOutlined, SettingOutlined, TeamOutlined } from '@ant-design/icons';
import {
  EMPLOYEE_STATUS_LABELS,
  EMPLOYEE_STATUSES,
  type AssignmentView,
  type AttendanceExceptions,
  type AttendanceRegister,
  type EmployeeListItem,
  type EmployeeStatus,
  type HrMasters,
  type HrSummary,
  type LeaveRequestView,
} from '@sipl/shared';
import { Button, Input, Select, Table, Tabs, message } from 'antd';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { DayStatusPill, EmployeeStatusPill, PunchPill } from '@/components/common/HrPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useHrAccess } from '@/modules/leads/access';
import { formatDisplayDate, todayIso } from '@/modules/leads/format';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import { LeaveModal } from '@/modules/hr/components/HrWidgets';
import { LeaveTable } from '@/modules/hr/pages/MyWorkspacePage';
import {
  applyLeaveFor,
  cancelLeave,
  decideLeave,
  decidePunch,
  decideRegularisation,
  decideSiteRequest,
  fetchEmployees,
  fetchExceptions,
  fetchHrMasters,
  fetchHrSummary,
  fetchLeaveRequests,
  fetchRegister,
  fetchSiteRequests,
  type Decision,
} from '@/modules/hr/services/hr-api';

type TabKey = 'employees' | 'attendance' | 'exceptions' | 'leave' | 'sites';
type Prompt = { title: string; okText: string; decision: Decision['decision'] | 'CANCEL'; run: (remarks: string | null) => Promise<unknown> };

export function HrPage() {
  const access = useHrAccess();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabKey | null) ?? 'employees';
  const [summary, setSummary] = useState<HrSummary | null>(null);
  const [masters, setMasters] = useState<HrMasters | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    void fetchHrSummary()
      .then(setSummary)
      .catch(() => undefined);
  }, [version]);
  useEffect(() => {
    void fetchHrMasters()
      .then(setMasters)
      .catch(() => undefined);
  }, []);

  const queues = summary?.queues;
  const cards: { key: TabKey; label: string; value: ReactNode; caption: string; tone: string; icon: ReactNode }[] = [
    {
      key: 'employees',
      label: 'Headcount',
      value: summary?.headcount.active ?? '–',
      caption: summary ? `${summary.headcount.onNotice} on notice · ${summary.headcount.noLogin} without login` : 'Employees on the roll today',
      tone: 'blue',
      icon: <TeamOutlined />,
    },
    {
      key: 'attendance',
      label: 'Present today',
      value: summary ? `${summary.today.present}` : '–',
      caption: summary ? `${summary.today.late} late · ${summary.today.onLeave} on leave · ${summary.today.notMarked} not marked` : 'Attendance today',
      tone: 'green',
      icon: <CalendarOutlined />,
    },
    {
      key: 'exceptions',
      label: 'Attendance exceptions',
      value: queues ? queues.punchExceptions + queues.regularisations : '–',
      caption: queues ? `${queues.punchExceptions} punches · ${queues.regularisations} regularisations` : 'Waiting for HR',
      tone: 'gold',
      icon: <AlertOutlined />,
    },
    {
      key: 'leave',
      label: 'Leave & site requests',
      value: queues ? queues.leave + queues.siteRequests : '–',
      caption: queues ? `${queues.leave} leave · ${queues.siteRequests} site access` : 'Pending decisions',
      tone: 'navy',
      icon: <EnvironmentOutlined />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="HR"
        subtitle="Employees, site access, geofenced attendance and leave. Punches outside a site's radius and regularisations come to HR for review."
        actions={
          <>
            <Button icon={<SettingOutlined />} onClick={() => navigate('/hr/setup')}>
              HR setup
            </Button>
            {access.manage ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/hr/employees/new')}>
                Add employee
              </Button>
            ) : null}
          </>
        }
      />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.label}
            type="button"
            className={`stat-card tone-${card.tone}${card.key === tab ? ' is-selected' : ''}`}
            onClick={() => setParams({ tab: card.key })}
          >
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value">{card.value}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="table-card">
        <Tabs
          className="px-4"
          activeKey={tab}
          onChange={(key) => setParams({ tab: key })}
          destroyOnHidden
          items={[
            { key: 'employees', label: 'Employees', children: <EmployeesTab masters={masters} /> },
            { key: 'attendance', label: 'Attendance register', children: <RegisterTab masters={masters} /> },
            { key: 'exceptions', label: `Exceptions${queues ? ` (${queues.punchExceptions + queues.regularisations})` : ''}`, children: <ExceptionsTab onChange={refresh} /> },
            { key: 'leave', label: `Leave${queues?.leave ? ` (${queues.leave})` : ''}`, children: <LeaveTab masters={masters} onChange={refresh} /> },
            { key: 'sites', label: `Site access${queues?.siteRequests ? ` (${queues.siteRequests})` : ''}`, children: <SiteRequestsTab onChange={refresh} /> },
          ]}
        />
      </section>
    </div>
  );
}

function EmployeesTab({ masters }: { masters: HrMasters | null }) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<EmployeeStatus | undefined>('ACTIVE');
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const [siteId, setSiteId] = useState<string | undefined>();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ rows: EmployeeListItem[]; total: number } | null>(null);
  useEffect(() => setPage(1), [q, status, departmentId, siteId]);
  useEffect(() => {
    let active = true;
    setResult(null);
    void fetchEmployees({ page, ...(q ? { q } : {}), ...(status ? { status } : {}), ...(departmentId ? { departmentId } : {}), ...(siteId ? { siteId } : {}) })
      .then((data) => active && setResult({ rows: data.employees, total: data.total }))
      .catch(() => active && setResult({ rows: [], total: 0 }));
    return () => {
      active = false;
    };
  }, [page, q, status, departmentId, siteId]);
  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const loading = result === null;
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap gap-2">
        <Input.Search allowClear placeholder="Search code, name, email or mobile" className="max-w-xs" onSearch={setQ} />
        <Select allowClear placeholder="Status" className="w-36" value={status} onChange={setStatus} options={EMPLOYEE_STATUSES.map((value) => ({ value, label: EMPLOYEE_STATUS_LABELS[value] }))} />
        <Select allowClear placeholder="Department" className="w-48" value={departmentId} onChange={setDepartmentId} options={(masters?.departments ?? []).map((item) => ({ value: item.id, label: item.name }))} />
        <Select allowClear placeholder="Site" className="w-48" value={siteId} onChange={setSiteId} options={(masters?.sites ?? []).map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} />
      </div>
      <Table<EmployeeListItem>
        rowKey="id"
        className="lead-table"
        loading={loading}
        dataSource={rows}
        scroll={{ x: 1000 }}
        pagination={{ current: page, total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        locale={{ emptyText: 'No employees match.' }}
        onRow={(row) => ({ onClick: () => navigate(`/hr/employees/${row.id}`), className: 'cursor-pointer' })}
        columns={[
          {
            title: 'Employee',
            key: 'name',
            width: 230,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.name}</button>
                <span className="lead-sub">
                  {row.code}
                  {row.hasLogin ? '' : ' · no login'}
                </span>
              </span>
            ),
          },
          { title: 'Department', key: 'department', render: (_v, row) => row.department?.name ?? '—' },
          { title: 'Designation', key: 'designation', render: (_v, row) => row.designation?.name ?? '—' },
          { title: 'Manager', key: 'manager', render: (_v, row) => row.manager?.name ?? '—' },
          { title: 'Sites today', key: 'sites', render: (_v, row) => row.sites.join(', ') || '—' },
          { title: 'Joined', key: 'joined', width: 120, render: (_v, row) => formatDisplayDate(row.joiningDate) },
          { title: 'Status', key: 'status', width: 120, render: (_v, row) => <EmployeeStatusPill status={row.status} /> },
        ]}
      />
    </div>
  );
}

function RegisterTab({ masters }: { masters: HrMasters | null }) {
  const navigate = useNavigate();
  const [date, setDate] = useState(todayIso());
  const [siteId, setSiteId] = useState<string | undefined>();
  const [departmentId, setDepartmentId] = useState<string | undefined>();
  const [register, setRegister] = useState<AttendanceRegister | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setRegister(null);
    setError(null);
    void fetchRegister({ date, ...(siteId ? { siteId } : {}), ...(departmentId ? { departmentId } : {}) })
      .then(setRegister)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the register.')));
  }, [date, siteId, departmentId]);
  const totals = register?.totals;
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="w-44" value={date} max={todayIso()} onChange={(event) => setDate(event.target.value || todayIso())} />
        <Select allowClear placeholder="Site" className="w-48" value={siteId} onChange={setSiteId} options={(masters?.sites ?? []).map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} />
        <Select allowClear placeholder="Department" className="w-48" value={departmentId} onChange={setDepartmentId} options={(masters?.departments ?? []).map((item) => ({ value: item.id, label: item.name }))} />
        {totals ? (
          <span className="flex flex-wrap gap-2 text-sm">
            <span className="package-tag">Present {totals.present}</span>
            <span className="package-tag">Late {totals.late}</span>
            <span className="package-tag">Leave {totals.onLeave}</span>
            <span className="package-tag">Absent {totals.absent}</span>
            <span className="package-tag">Not marked {register?.notMarked ?? 0}</span>
          </span>
        ) : null}
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <Table
        rowKey={(row) => row.employee.id}
        className="lead-table"
        loading={register === null && !error}
        dataSource={register?.rows ?? []}
        pagination={false}
        scroll={{ x: 900 }}
        onRow={(row) => ({ onClick: () => navigate(`/hr/employees/${row.employee.id}?tab=attendance`), className: 'cursor-pointer' })}
        columns={[
          { title: 'Employee', key: 'employee', render: (_v, row) => `${row.employee.code} · ${row.employee.name}` },
          { title: 'Department', key: 'department', render: (_v, row) => row.employee.department ?? '—' },
          { title: 'Status', key: 'status', width: 180, render: (_v, row) => <DayStatusPill status={row.status} late={row.late} leave={row.leave} /> },
          { title: 'In', key: 'in', width: 70, render: (_v, row) => row.firstIn ?? '—' },
          { title: 'Out', key: 'out', width: 70, render: (_v, row) => row.lastOut ?? '—' },
          { title: 'Hours', key: 'hours', width: 70, align: 'right', render: (_v, row) => (row.hours === null ? '—' : row.hours.toFixed(2)) },
          { title: 'Sites', key: 'sites', render: (_v, row) => row.sites.join(', ') || '—' },
          {
            title: 'Notes',
            key: 'notes',
            render: (_v, row) => [row.regularised ? 'Regularised' : null, row.pendingExceptions ? `${row.pendingExceptions} punch(es) to review` : null].filter(Boolean).join(' · ') || '',
          },
        ]}
      />
    </div>
  );
}

function useDecisionPrompt(onDone: () => void) {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const modal = (
    <RemarksModal
      open={prompt !== null}
      title={prompt?.title ?? ''}
      okText={prompt?.okText ?? 'Save'}
      danger={prompt?.decision !== 'APPROVE'}
      required={prompt?.decision !== 'APPROVE'}
      label={prompt?.decision === 'CANCEL' ? 'Reason' : 'Remarks'}
      onClose={() => setPrompt(null)}
      onSubmit={async (remarks) => {
        if (!prompt) return;
        await prompt.run(remarks);
        void message.success('Saved.');
        onDone();
      }}
    />
  );
  return { modal, ask: setPrompt };
}

function ExceptionsTab({ onChange }: { onChange: () => void }) {
  const [data, setData] = useState<AttendanceExceptions | null>(null);
  const load = useCallback(() => {
    void fetchExceptions()
      .then(setData)
      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to load exceptions.')));
  }, []);
  useEffect(load, [load]);
  const { modal, ask } = useDecisionPrompt(() => {
    load();
    onChange();
  });
  const decide = (kind: 'punch' | 'regularisation', id: string, label: string, decision: Decision['decision']) =>
    ask({
      title: `${decision === 'APPROVE' ? 'Approve' : 'Reject'} ${label}`,
      okText: decision === 'APPROVE' ? 'Approve' : 'Reject',
      decision,
      run: (remarks) => (kind === 'punch' ? decidePunch(id, { decision, remarks }) : decideRegularisation(id, { decision, remarks })),
    });
  const buttons = (can: boolean, run: (decision: Decision['decision']) => void) =>
    can ? (
      <span className="flex gap-1">
        <Button size="small" type="primary" onClick={() => run('APPROVE')}>
          Approve
        </Button>
        <Button size="small" danger onClick={() => run('REJECT')}>
          Reject
        </Button>
      </span>
    ) : null;
  return (
    <div className="space-y-4 pb-4">
      <h3 className="text-sm font-semibold">Punches outside the geofence</h3>
      <Table
        size="small"
        rowKey="id"
        loading={data === null}
        dataSource={data?.punches ?? []}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{ emptyText: 'No punches waiting for review.' }}
        columns={[
          { title: 'Employee', key: 'employee', render: (_v, row) => (row.employee ? `${row.employee.code} · ${row.employee.name}` : '—') },
          { title: 'When', key: 'when', render: (_v, row) => `${formatDisplayDate(row.workDate)} ${row.time} · ${row.type}` },
          { title: 'Site', key: 'site', render: (_v, row) => row.site?.code ?? '—' },
          {
            title: 'Why',
            key: 'why',
            render: (_v, row) => (
              <span className="flex flex-col">
                <span>{row.exceptionReason}</span>
                {row.employeeNote ? <span className="text-xs text-slate-500">Employee: {row.employeeNote}</span> : null}
                {row.latitude !== null ? (
                  <a className="text-xs" href={`https://www.google.com/maps?q=${row.latitude},${row.longitude}`} target="_blank" rel="noreferrer">
                    View location{row.accuracyM ? ` (±${Math.round(row.accuracyM)} m)` : ''}
                  </a>
                ) : null}
              </span>
            ),
          },
          { title: 'Check', key: 'status', render: (_v, row) => <PunchPill status={row.status} /> },
          { title: '', key: 'actions', width: 170, render: (_v, row) => buttons(row.can.decide, (decision) => decide('punch', row.id, `punch by ${row.employee?.name ?? ''}`, decision)) },
        ]}
      />
      <h3 className="text-sm font-semibold">Regularisation requests</h3>
      <Table
        size="small"
        rowKey="id"
        loading={data === null}
        dataSource={data?.regularisations ?? []}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{ emptyText: 'No regularisations waiting.' }}
        columns={[
          { title: 'Employee', key: 'employee', render: (_v, row) => (row.employee ? `${row.employee.code} · ${row.employee.name}` : '—') },
          { title: 'Date', key: 'date', render: (_v, row) => formatDisplayDate(row.workDate) },
          { title: 'Times', key: 'times', render: (_v, row) => `${row.inTime} – ${row.outTime}${row.site ? ` · ${row.site.code}` : ''}` },
          { title: 'Reason', dataIndex: 'reason' },
          { title: '', key: 'actions', width: 170, render: (_v, row) => buttons(row.can.decide, (decision) => decide('regularisation', row.id, `regularisation for ${formatDisplayDate(row.workDate)}`, decision)) },
        ]}
      />
      {modal}
    </div>
  );
}

function LeaveTab({ masters, onChange }: { masters: HrMasters | null; onChange: () => void }) {
  const access = useHrAccess();
  const [status, setStatus] = useState<string | undefined>('PENDING');
  const [rows, setRows] = useState<LeaveRequestView[] | null>(null);
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<{ id: string; label: string }[]>([]);
  const load = useCallback(() => {
    setRows(null);
    void fetchLeaveRequests(status ? { status } : {})
      .then((result) => setRows(result.requests))
      .catch((reason: unknown) => {
        setRows([]);
        void message.error(readApiError(reason, 'Unable to load leave.'));
      });
  }, [status]);
  useEffect(load, [load]);
  useEffect(() => {
    if (open && people.length === 0) {
      void fetchEmployees({ status: 'ACTIVE', pageSize: 100 }).then((result) => setPeople(result.employees.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}` }))));
    }
  }, [open, people.length]);
  const { modal, ask } = useDecisionPrompt(() => {
    load();
    onChange();
  });
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select
          allowClear
          placeholder="All statuses"
          className="w-40"
          value={status}
          onChange={setStatus}
          options={['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'].map((value) => ({ value, label: value[0] + value.slice(1).toLowerCase() }))}
        />
        {access.manage || access.leave ? (
          <Button icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            Record leave
          </Button>
        ) : null}
      </div>
      <LeaveTable
        rows={rows ?? []}
        showEmployee
        empty="No leave requests."
        onDecide={(leave, decision) =>
          ask({ title: `${decision === 'APPROVE' ? 'Approve' : 'Reject'} ${leave.code}`, okText: decision === 'APPROVE' ? 'Approve' : 'Reject', decision, run: (remarks) => decideLeave(leave.id, { decision, remarks }) })
        }
        onCancel={(leave) => ask({ title: `Cancel ${leave.code}`, okText: 'Cancel leave', decision: 'CANCEL', run: (remarks) => cancelLeave(leave.id, remarks ?? '') })}
      />
      <LeaveModal
        open={open}
        leaveTypes={(masters?.leaveTypes ?? []).filter((item) => item.status === 'ACTIVE')}
        employees={people}
        onClose={() => setOpen(false)}
        onSubmit={async (input) => {
          const created = await applyLeaveFor({ ...input, employeeId: input.employeeId ?? '' });
          void message.success(`${created.code} recorded; it still needs a decision.`);
          load();
          onChange();
        }}
      />
      {modal}
    </div>
  );
}

function SiteRequestsTab({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('REQUESTED');
  const [data, setData] = useState<{ requests: AssignmentView[]; can: { decide: boolean } } | null>(null);
  const load = useCallback(() => {
    setData(null);
    void fetchSiteRequests(status)
      .then(setData)
      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to load requests.')));
  }, [status]);
  useEffect(load, [load]);
  const { modal, ask } = useDecisionPrompt(() => {
    load();
    onChange();
  });
  return (
    <div className="space-y-3 pb-4">
      <Select
        className="w-40"
        value={status}
        onChange={setStatus}
        options={[
          { value: 'REQUESTED', label: 'Pending' },
          { value: 'ACTIVE', label: 'Approved' },
          { value: 'REJECTED', label: 'Rejected' },
        ]}
      />
      <Table
        size="small"
        rowKey="id"
        loading={data === null}
        dataSource={data?.requests ?? []}
        pagination={false}
        scroll={{ x: 900 }}
        locale={{ emptyText: 'No site access requests.' }}
        columns={[
          { title: 'Employee', key: 'employee', render: (_v, row) => (row.employee ? `${row.employee.code} · ${row.employee.name}` : '—') },
          { title: 'Site', key: 'site', render: (_v, row) => (row.site ? `${row.site.code} · ${row.site.name}` : '—') },
          { title: 'Period', key: 'period', render: (_v, row) => `${formatDisplayDate(row.validFrom)} – ${row.validTo ? formatDisplayDate(row.validTo) : 'open'}` },
          { title: 'Reason', key: 'reason', render: (_v, row) => row.reason ?? '' },
          { title: 'Requested', key: 'requested', render: (_v, row) => `${row.requestedBy.name}, ${formatDisplayDate(row.createdAt)}` },
          {
            title: '',
            key: 'actions',
            width: 170,
            render: (_v, row) =>
              row.status === 'REQUESTED' && data?.can.decide ? (
                <span className="flex gap-1">
                  {(['APPROVE', 'REJECT'] as const).map((decision) => (
                    <Button
                      key={decision}
                      size="small"
                      type={decision === 'APPROVE' ? 'primary' : 'default'}
                      danger={decision === 'REJECT'}
                      onClick={() =>
                        ask({
                          title: `${decision === 'APPROVE' ? 'Approve' : 'Reject'} ${row.site?.code ?? 'site'} access for ${row.employee?.name ?? ''}`,
                          okText: decision === 'APPROVE' ? 'Approve' : 'Reject',
                          decision,
                          run: (remarks) => decideSiteRequest(row.id, { decision, remarks }),
                        })
                      }
                    >
                      {decision === 'APPROVE' ? 'Approve' : 'Reject'}
                    </Button>
                  ))}
                </span>
              ) : (
                row.remarks ?? ''
              ),
          },
        ]}
      />
      {modal}
    </div>
  );
}
