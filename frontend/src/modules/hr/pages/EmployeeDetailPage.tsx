import { ArrowLeftOutlined, EditOutlined, EnvironmentOutlined, LogoutOutlined, RetweetOutlined, SwapOutlined } from '@ant-design/icons';
import {
  EMPLOYEE_EVENT_LABELS,
  EMPLOYMENT_TYPE_LABELS,
  type AttendanceMonth,
  type EmployeeDetail,
  type EmployeeListItem,
  type HrMasters,
} from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Form, Input, InputNumber, Select, Table, Tabs, Timeline, message } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { AssignmentPill, EmployeeStatusPill } from '@/components/common/HrPills';
import { DocumentsCard } from '@/modules/documents/components/DocumentsCard';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, todayIso } from '@/modules/leads/format';
import { AttendanceMonthView, BalanceStrip, MonthSwitch, SimpleFormModal, monthOf } from '@/modules/hr/components/HrWidgets';
import {
  assignSite,
  changeEmployee,
  endAssignment,
  fetchEmployee,
  fetchEmployeeMonth,
  fetchEmployees,
  fetchHrMasters,
  rejoinEmployee,
  separateEmployee,
  setAllocation,
} from '@/modules/hr/services/hr-api';

type Modal = 'assign' | 'change' | 'separate' | 'rejoin' | 'allocation' | { end: string } | null;

export function EmployeeDetailPage() {
  const { employeeId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [detail, setDetail] = useState<EmployeeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [masters, setMasters] = useState<HrMasters | null>(null);
  const [people, setPeople] = useState<EmployeeListItem[]>([]);
  const [modal, setModal] = useState<Modal>(null);
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [monthData, setMonthData] = useState<AttendanceMonth | null>(null);

  const load = useCallback(() => {
    if (!employeeId) return;
    void fetchEmployee(employeeId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this employee.')));
  }, [employeeId]);
  useEffect(load, [load]);
  useEffect(() => {
    void fetchHrMasters().then(setMasters).catch(() => undefined);
    void fetchEmployees({ status: 'ACTIVE', pageSize: 100 }).then((result) => setPeople(result.employees)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!employeeId) return;
    setMonthData(null);
    void fetchEmployeeMonth(employeeId, month).then(setMonthData).catch(() => undefined);
  }, [employeeId, month, detail]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { employee, can } = detail;
  const saved = (next: EmployeeDetail, text: string) => {
    setDetail(next);
    void message.success(text);
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {employee.name}
            <EmployeeStatusPill status={employee.status} />
          </span>
        }
        subtitle={[employee.code, employee.designation?.name, employee.department?.name, EMPLOYMENT_TYPE_LABELS[employee.employmentType]].filter(Boolean).join(' · ')}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/hr')}>
              HR
            </Button>
            {can.manage ? (
              <>
                <Button icon={<EditOutlined />} onClick={() => navigate(`/hr/employees/${employee.id}/edit`)}>
                  Edit profile
                </Button>
                {employee.status !== 'SEPARATED' ? (
                  <Button icon={<SwapOutlined />} onClick={() => setModal('change')}>
                    Transfer / role change
                  </Button>
                ) : null}
              </>
            ) : null}
            {can.separate ? (
              <Button danger icon={<LogoutOutlined />} onClick={() => setModal('separate')}>
                Record separation
              </Button>
            ) : null}
            {can.rejoin ? (
              <Button icon={<RetweetOutlined />} onClick={() => setModal('rejoin')}>
                {employee.status === 'ON_NOTICE' ? 'Withdraw resignation' : 'Rejoin'}
              </Button>
            ) : null}
          </>
        }
      />
      {employee.status !== 'ACTIVE' && employee.separationDate ? (
        <Alert
          type="warning"
          showIcon
          title={`${employee.status === 'ON_NOTICE' ? 'On notice; last working day' : 'Left on'} ${formatDisplayDate(employee.separationDate)}`}
          description={employee.separationReason}
        />
      ) : null}
      <section className="table-card">
        <Tabs
          className="px-4 pb-4"
          activeKey={params.get('tab') ?? 'profile'}
          onChange={(tab) => setParams({ tab })}
          items={[
            {
              key: 'profile',
              label: 'Profile',
              children: (
                <div className="space-y-4">
                  <Descriptions bordered size="small" column={{ xs: 1, md: 2, lg: 3 }}>
                    <Descriptions.Item label="Employee code">{employee.code}</Descriptions.Item>
                    <Descriptions.Item label="Joined">{formatDisplayDate(employee.joiningDate)}</Descriptions.Item>
                    <Descriptions.Item label="Reporting manager">{employee.manager ? `${employee.manager.code} · ${employee.manager.name}` : '—'}</Descriptions.Item>
                    <Descriptions.Item label="Email">{employee.email ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Mobile">{employee.mobile ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Login">{employee.user ? employee.user.email : 'Not linked'}</Descriptions.Item>
                    <Descriptions.Item label="Date of birth">{formatDisplayDate(employee.dateOfBirth)}</Descriptions.Item>
                    <Descriptions.Item label="Gender">{employee.gender ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Emergency contact">{employee.emergencyContact ?? '—'}</Descriptions.Item>
                    <Descriptions.Item label="Address" span={3}>
                      {employee.address ?? '—'}
                    </Descriptions.Item>
                    <Descriptions.Item label="Direct reports" span={3}>
                      {detail.reports.length ? detail.reports.map((report) => `${report.code} ${report.name}`).join(', ') : 'None'}
                    </Descriptions.Item>
                  </Descriptions>
                  <Card size="small" title="Employment history">
                    <Timeline
                      items={detail.events.map((event) => ({
                        content: (
                          <div>
                            <strong>{EMPLOYEE_EVENT_LABELS[event.type]}</strong> · effective {formatDisplayDate(event.effectiveDate)}
                            <div className="text-sm">{event.details}</div>
                            <div className="text-xs text-slate-500">
                              {event.by.name}, {formatDateTime(event.at)}
                            </div>
                          </div>
                        ),
                      }))}
                    />
                  </Card>
                </div>
              ),
            },
            {
              key: 'sites',
              label: 'Sites',
              children: (
                <div className="space-y-3">
                  {can.manage && employee.status !== 'SEPARATED' ? (
                    <Button icon={<EnvironmentOutlined />} onClick={() => setModal('assign')}>
                      Assign site
                    </Button>
                  ) : null}
                  <Table
                    size="small"
                    rowKey="id"
                    pagination={false}
                    dataSource={detail.assignments}
                    locale={{ emptyText: 'No site assignments. The employee cannot punch until a site is assigned.' }}
                    columns={[
                      { title: 'Site', key: 'site', render: (_v, row) => (row.site ? `${row.site.code} · ${row.site.name}` : '—') },
                      { title: 'From', key: 'from', render: (_v, row) => formatDisplayDate(row.validFrom) },
                      { title: 'To', key: 'to', render: (_v, row) => (row.validTo ? formatDisplayDate(row.validTo) : 'Open') },
                      { title: 'Status', key: 'status', render: (_v, row) => <AssignmentPill assignment={row} /> },
                      { title: 'By', key: 'by', render: (_v, row) => (row.decidedBy ?? row.requestedBy).name },
                      { title: 'Note', key: 'note', render: (_v, row) => row.remarks ?? row.reason ?? '' },
                      {
                        title: '',
                        key: 'actions',
                        render: (_v, row) =>
                          can.manage && row.status === 'ACTIVE' ? (
                            <Button size="small" onClick={() => setModal({ end: row.id })}>
                              End
                            </Button>
                          ) : null,
                      },
                    ]}
                  />
                </div>
              ),
            },
            ...(can.manage ? [{ key: 'documents', label: 'Documents', children: <DocumentsCard entity="EMPLOYEE" entityId={employee.id} /> }] : []),
            {
              key: 'attendance',
              label: 'Attendance',
              children: (
                <div className="space-y-3">
                  <MonthSwitch month={month} onChange={setMonth} />
                  <AttendanceMonthView data={monthData} />
                </div>
              ),
            },
            {
              key: 'leave',
              label: 'Leave balance',
              children: (
                <div className="space-y-3">
                  <BalanceStrip balances={detail.leaveBalances} />
                  {can.manage ? (
                    <Button onClick={() => setModal('allocation')}>Set entitlement for a year</Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </section>

      <SimpleFormModal<{ siteId: string; validFrom: string; validTo?: string }>
        open={modal === 'assign'}
        title={`Assign ${employee.name} to a site`}
        okText="Assign"
        onClose={() => setModal(null)}
        onSubmit={async (values) => {
          await assignSite({ employeeId: employee.id, siteId: values.siteId, validFrom: values.validFrom, validTo: values.validTo || null });
          void message.success('Site assigned.');
          load();
        }}
      >
        <Form.Item name="siteId" label="Site" rules={[{ required: true, message: 'Choose a site.' }]}>
          <Select
            showSearch
            optionFilterProp="label"
            options={(masters?.sites ?? []).filter((site) => site.status === 'ACTIVE').map((site) => ({ value: site.id, label: `${site.code} · ${site.name}${site.mapped ? '' : ' (location not set)'}` }))}
          />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-2">
          <Form.Item name="validFrom" label="From" initialValue={todayIso()} rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="validTo" label="To (optional)">
            <Input type="date" />
          </Form.Item>
        </div>
      </SimpleFormModal>

      <SimpleFormModal<{ validTo: string }>
        open={typeof modal === 'object' && modal !== null}
        title="End site assignment"
        okText="End assignment"
        danger
        onClose={() => setModal(null)}
        onSubmit={async (values) => {
          if (typeof modal === 'object' && modal) await endAssignment(modal.end, values.validTo);
          void message.success('Assignment ended.');
          load();
        }}
      >
        <Form.Item name="validTo" label="Last day at this site" initialValue={todayIso()} rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
      </SimpleFormModal>

      <SimpleFormModal<{ departmentId?: string; designationId?: string; managerId?: string; effectiveDate: string; remarks?: string }>
        open={modal === 'change'}
        title="Transfer or role change"
        okText="Save change"
        onClose={() => setModal(null)}
        onSubmit={async (values) => {
          saved(
            await changeEmployee(employee.id, {
              departmentId: values.departmentId ?? null,
              designationId: values.designationId ?? null,
              managerId: values.managerId ?? null,
              effectiveDate: values.effectiveDate,
              remarks: values.remarks?.trim() || null,
            }),
            'Change recorded.',
          );
        }}
      >
        <Form.Item name="departmentId" label="Department" initialValue={employee.departmentId ?? undefined}>
          <Select allowClear options={(masters?.departments ?? []).filter((item) => item.status === 'ACTIVE' || item.id === employee.departmentId).map((item) => ({ value: item.id, label: item.name }))} />
        </Form.Item>
        <Form.Item name="designationId" label="Designation" initialValue={employee.designationId ?? undefined}>
          <Select allowClear options={(masters?.designations ?? []).filter((item) => item.status === 'ACTIVE' || item.id === employee.designationId).map((item) => ({ value: item.id, label: item.name }))} />
        </Form.Item>
        <Form.Item name="managerId" label="Reporting manager" initialValue={employee.managerId ?? undefined}>
          <Select allowClear showSearch optionFilterProp="label" options={people.filter((item) => item.id !== employee.id).map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} />
        </Form.Item>
        <Form.Item name="effectiveDate" label="Effective from" initialValue={todayIso()} rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
        <Form.Item name="remarks" label="Remarks">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </SimpleFormModal>

      <SimpleFormModal<{ separationDate: string; reason: string }>
        open={modal === 'separate'}
        title={`Record separation for ${employee.name}`}
        okText="Record separation"
        danger
        onClose={() => setModal(null)}
        onSubmit={async (values) => saved(await separateEmployee(employee.id, { separationDate: values.separationDate, reason: values.reason.trim() }), 'Separation recorded.')}
      >
        <Form.Item name="separationDate" label="Last working day" rules={[{ required: true, message: 'Enter the last working day.' }]}>
          <Input type="date" min={employee.joiningDate} />
        </Form.Item>
        <Form.Item name="reason" label="Reason" rules={[{ required: true, min: 3, message: 'Give the reason.' }]}>
          <Input.TextArea rows={2} maxLength={500} />
        </Form.Item>
        <p className="text-xs text-slate-500">Site access ends on the last working day and leave requests after it are cancelled.</p>
      </SimpleFormModal>

      <SimpleFormModal<{ rejoinDate: string; remarks?: string }>
        open={modal === 'rejoin'}
        title={employee.status === 'ON_NOTICE' ? 'Withdraw resignation' : `Rejoin ${employee.name}`}
        okText="Save"
        onClose={() => setModal(null)}
        onSubmit={async (values) => saved(await rejoinEmployee(employee.id, { rejoinDate: values.rejoinDate, remarks: values.remarks?.trim() || null }), 'Employee is active again.')}
      >
        <Form.Item name="rejoinDate" label="Effective date" initialValue={todayIso()} rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
        <Form.Item name="remarks" label="Remarks">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </SimpleFormModal>

      <SimpleFormModal<{ leaveTypeId: string; year: number; days: number }>
        open={modal === 'allocation'}
        title="Set leave entitlement"
        okText="Save"
        onClose={() => setModal(null)}
        onSubmit={async (values) => saved(await setAllocation(employee.id, values), 'Entitlement saved.')}
      >
        <Form.Item name="leaveTypeId" label="Leave type" rules={[{ required: true }]}>
          <Select options={(masters?.leaveTypes ?? []).map((item) => ({ value: item.id, label: `${item.code} · ${item.name} (default ${item.annualDays})` }))} />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-2">
          <Form.Item name="year" label="Year" initialValue={Number(todayIso().slice(0, 4))} rules={[{ required: true }]}>
            <InputNumber className="w-full" min={2000} max={2100} />
          </Form.Item>
          <Form.Item name="days" label="Days" rules={[{ required: true }]}>
            <InputNumber className="w-full" min={0} max={366} step={0.5} />
          </Form.Item>
        </div>
        <p className="text-xs text-slate-500">Overrides the leave type's annual days for this employee, e.g. pro-rated for a mid-year joiner.</p>
      </SimpleFormModal>
    </div>
  );
}
