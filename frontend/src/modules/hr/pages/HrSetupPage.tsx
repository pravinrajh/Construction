import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { WEEKDAY_LABELS, type HrMasters, type HrMasterView, type HrRules, type LeaveTypeView, type WorkSiteView } from '@sipl/shared';
import { Alert, Button, Card, Checkbox, Form, Input, InputNumber, Radio, Select, Switch, Table, Tabs, message } from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate } from '@/modules/leads/format';
import { SimpleFormModal } from '@/modules/hr/components/HrWidgets';
import {
  createHoliday,
  createLeaveType,
  createMaster,
  createSite,
  deleteHoliday,
  fetchHrMasters,
  updateLeaveType,
  updateMaster,
  updateRules,
  updateSite,
} from '@/modules/hr/services/hr-api';

const statusOptions = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'INACTIVE', label: 'Inactive' },
];

/** HR masters (BRD 5.1, 5.3, 5.4): departments, designations, sites and geofences, leave types, holidays and attendance rules. */
export function HrSetupPage() {
  const navigate = useNavigate();
  const [masters, setMasters] = useState<HrMasters | null>(null);
  const [year, setYear] = useState<number | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    void fetchHrMasters(year)
      .then(setMasters)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load HR setup.')));
  }, [year]);
  useEffect(load, [load]);
  if (!masters) return error ? <Alert type="error" showIcon title={error} /> : null;
  const manage = masters.can.manage;
  return (
    <div className="space-y-4">
      <PageTitle
        title="HR setup"
        subtitle="Unsigned BRD items (weekly offs, shift, geofence policy) are company settings here, so they can change without code."
        actions={
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/hr')}>
            HR
          </Button>
        }
      />
      {!manage ? <Alert type="info" showIcon title="View only. Changing HR setup needs the hr.manage permission." /> : null}
      <section className="table-card">
        <Tabs
          className="px-4 pb-4"
          items={[
            { key: 'org', label: 'Departments & designations', children: <MastersTab masters={masters} manage={manage} onChange={load} /> },
            { key: 'sites', label: 'Sites & geofence', children: <SitesTab masters={masters} manage={manage} onChange={load} /> },
            { key: 'leave', label: 'Leave types', children: <LeaveTypesTab rows={masters.leaveTypes} manage={manage} onChange={load} /> },
            { key: 'holidays', label: 'Holidays', children: <HolidaysTab masters={masters} manage={manage} onChange={load} onYear={setYear} /> },
            { key: 'rules', label: 'Attendance rules', children: <RulesTab rules={masters.rules} manage={manage} onChange={load} /> },
          ]}
        />
      </section>
    </div>
  );
}

function MastersTab({ masters, manage, onChange }: { masters: HrMasters; manage: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState<HrMasterView | 'DEPARTMENT' | 'DESIGNATION' | null>(null);
  const list = (title: string, kind: 'DEPARTMENT' | 'DESIGNATION', rows: HrMasterView[]) => (
    <Card
      size="small"
      title={title}
      extra={
        manage ? (
          <Button size="small" icon={<PlusOutlined />} onClick={() => setEditing(kind)}>
            Add
          </Button>
        ) : null
      }
    >
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={rows}
        locale={{ emptyText: 'None yet.' }}
        columns={[
          { title: 'Name', dataIndex: 'name' },
          { title: 'Status', key: 'status', width: 100, render: (_v, row) => (row.status === 'ACTIVE' ? 'Active' : 'Inactive') },
          { title: '', key: 'edit', width: 70, render: (_v, row) => (manage ? <Button size="small" onClick={() => setEditing(row)}>Edit</Button> : null) },
        ]}
      />
    </Card>
  );
  const isNew = typeof editing === 'string';
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {list('Departments', 'DEPARTMENT', masters.departments)}
      {list('Designations', 'DESIGNATION', masters.designations)}
      <SimpleFormModal<{ name: string; status: 'ACTIVE' | 'INACTIVE' }>
        open={editing !== null}
        title={isNew ? `Add ${editing === 'DEPARTMENT' ? 'department' : 'designation'}` : `Edit ${typeof editing === 'object' && editing ? editing.name : ''}`}
        okText="Save"
        onClose={() => setEditing(null)}
        onSubmit={async (values) => {
          if (isNew) await createMaster({ kind: editing, name: values.name.trim() });
          else if (editing) await updateMaster(editing.id, { name: values.name.trim(), status: values.status });
          void message.success('Saved.');
          onChange();
        }}
      >
        <Form.Item name="name" label="Name" initialValue={typeof editing === 'object' && editing ? editing.name : undefined} rules={[{ required: true, message: 'Enter a name.' }]}>
          <Input maxLength={120} />
        </Form.Item>
        {!isNew ? (
          <Form.Item name="status" label="Status" initialValue={typeof editing === 'object' && editing ? editing.status : 'ACTIVE'}>
            <Radio.Group options={statusOptions} />
          </Form.Item>
        ) : null}
      </SimpleFormModal>
    </div>
  );
}

type SiteValues = { code: string; name: string; projectId?: string; address?: string; latitude?: number; longitude?: number; radiusM: number; status: 'ACTIVE' | 'INACTIVE' };

function SitesTab({ masters, manage, onChange }: { masters: HrMasters; manage: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState<WorkSiteView | 'new' | null>(null);
  const site = typeof editing === 'object' ? editing : null;
  return (
    <div className="space-y-3">
      {manage ? (
        <Button icon={<PlusOutlined />} onClick={() => setEditing('new')}>
          Add site
        </Button>
      ) : null}
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={masters.sites}
        locale={{ emptyText: 'No sites yet. Add the head office and each project site with its location.' }}
        scroll={{ x: 900 }}
        columns={[
          { title: 'Code', dataIndex: 'code', width: 110 },
          { title: 'Name', dataIndex: 'name' },
          { title: 'Project', key: 'project', render: (_v, row) => row.project?.code ?? '—' },
          {
            title: 'Location',
            key: 'location',
            render: (_v, row) =>
              row.mapped ? (
                <a href={`https://www.google.com/maps?q=${row.latitude},${row.longitude}`} target="_blank" rel="noreferrer">
                  {row.latitude?.toFixed(5)}, {row.longitude?.toFixed(5)}
                </a>
              ) : (
                <span className="text-amber-700">Not set: every punch here goes to review</span>
              ),
          },
          { title: 'Radius', key: 'radius', width: 90, render: (_v, row) => `${row.radiusM} m` },
          { title: 'Status', key: 'status', width: 90, render: (_v, row) => (row.status === 'ACTIVE' ? 'Active' : 'Inactive') },
          { title: '', key: 'edit', width: 70, render: (_v, row) => (manage ? <Button size="small" onClick={() => setEditing(row)}>Edit</Button> : null) },
        ]}
      />
      <SimpleFormModal<SiteValues>
        open={editing !== null}
        title={site ? `Edit ${site.code}` : 'Add site'}
        okText="Save"
        onClose={() => setEditing(null)}
        onSubmit={async (values) => {
          const input = {
            code: values.code,
            name: values.name.trim(),
            projectId: values.projectId ?? null,
            address: values.address?.trim() || null,
            latitude: values.latitude ?? null,
            longitude: values.longitude ?? null,
            radiusM: values.radiusM,
            status: values.status,
          };
          if (site) await updateSite(site.id, input);
          else await createSite(input);
          void message.success('Site saved.');
          onChange();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[140px_1fr]">
          <Form.Item name="code" label="Code" initialValue={site?.code} rules={[{ required: true, message: 'Enter a code.' }]}>
            <Input maxLength={32} placeholder="HO" />
          </Form.Item>
          <Form.Item name="name" label="Name" initialValue={site?.name} rules={[{ required: true, message: 'Enter a name.' }]}>
            <Input maxLength={200} />
          </Form.Item>
        </div>
        <Form.Item name="projectId" label="Project (optional)" initialValue={site?.project?.id}>
          <Select allowClear showSearch optionFilterProp="label" options={masters.projects.map((project) => ({ value: project.id, label: `${project.code} · ${project.name}` }))} />
        </Form.Item>
        <Form.Item name="address" label="Address" initialValue={site?.address ?? undefined}>
          <Input maxLength={500} />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-3">
          <Form.Item name="latitude" label="Latitude" initialValue={site?.latitude ?? undefined}>
            <InputNumber className="w-full" min={-90} max={90} step={0.0001} />
          </Form.Item>
          <Form.Item name="longitude" label="Longitude" initialValue={site?.longitude ?? undefined}>
            <InputNumber className="w-full" min={-180} max={180} step={0.0001} />
          </Form.Item>
          <Form.Item name="radiusM" label="Radius (m)" initialValue={site?.radiusM ?? masters.rules.defaultRadiusM} rules={[{ required: true }]}>
            <InputNumber className="w-full" min={20} max={10000} />
          </Form.Item>
        </div>
        <p className="-mt-2 mb-3 text-xs text-slate-500">Copy the coordinates from a map pin at the site entrance. Each site has its own radius.</p>
        <Form.Item name="status" label="Status" initialValue={site?.status ?? 'ACTIVE'}>
          <Radio.Group options={statusOptions} />
        </Form.Item>
      </SimpleFormModal>
    </div>
  );
}

function LeaveTypesTab({ rows, manage, onChange }: { rows: LeaveTypeView[]; manage: boolean; onChange: () => void }) {
  const [editing, setEditing] = useState<LeaveTypeView | 'new' | null>(null);
  const type = typeof editing === 'object' ? editing : null;
  return (
    <div className="space-y-3">
      {manage ? (
        <Button icon={<PlusOutlined />} onClick={() => setEditing('new')}>
          Add leave type
        </Button>
      ) : null}
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={rows}
        columns={[
          { title: 'Code', dataIndex: 'code', width: 80 },
          { title: 'Name', dataIndex: 'name' },
          { title: 'Days / year', key: 'days', width: 110, render: (_v, row) => (row.annualDays === 0 && !row.paid ? 'No quota' : row.annualDays) },
          { title: 'Paid', key: 'paid', width: 70, render: (_v, row) => (row.paid ? 'Yes' : 'No') },
          { title: 'Half day', key: 'half', width: 90, render: (_v, row) => (row.allowHalfDay ? 'Allowed' : 'No') },
          { title: 'Status', key: 'status', width: 90, render: (_v, row) => (row.status === 'ACTIVE' ? 'Active' : 'Inactive') },
          { title: '', key: 'edit', width: 70, render: (_v, row) => (manage ? <Button size="small" onClick={() => setEditing(row)}>Edit</Button> : null) },
        ]}
      />
      <SimpleFormModal<Omit<LeaveTypeView, 'id'>>
        open={editing !== null}
        title={type ? `Edit ${type.code}` : 'Add leave type'}
        okText="Save"
        onClose={() => setEditing(null)}
        onSubmit={async (values) => {
          const input = { ...values, name: values.name.trim(), paid: Boolean(values.paid), allowHalfDay: Boolean(values.allowHalfDay) };
          if (type) await updateLeaveType(type.id, input);
          else await createLeaveType(input);
          void message.success('Leave type saved.');
          onChange();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[120px_1fr]">
          <Form.Item name="code" label="Code" initialValue={type?.code} rules={[{ required: true }]}>
            <Input maxLength={16} placeholder="CL" />
          </Form.Item>
          <Form.Item name="name" label="Name" initialValue={type?.name} rules={[{ required: true }]}>
            <Input maxLength={100} />
          </Form.Item>
        </div>
        <Form.Item name="annualDays" label="Days per year" initialValue={type?.annualDays ?? 12} rules={[{ required: true }]} extra="Use 0 with Paid off for loss-of-pay leave with no quota.">
          <InputNumber min={0} max={366} step={0.5} />
        </Form.Item>
        <div className="flex gap-6">
          <Form.Item name="paid" label="Paid" valuePropName="checked" initialValue={type?.paid ?? true}>
            <Switch />
          </Form.Item>
          <Form.Item name="allowHalfDay" label="Half day allowed" valuePropName="checked" initialValue={type?.allowHalfDay ?? true}>
            <Switch />
          </Form.Item>
        </div>
        <Form.Item name="status" label="Status" initialValue={type?.status ?? 'ACTIVE'}>
          <Radio.Group options={statusOptions} />
        </Form.Item>
      </SimpleFormModal>
    </div>
  );
}

function HolidaysTab({ masters, manage, onChange, onYear }: { masters: HrMasters; manage: boolean; onChange: () => void; onYear: (year: number) => void }) {
  const [open, setOpen] = useState(false);
  const year = masters.holidayYear;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={year} className="w-28" onChange={onYear} options={[year - 1, year, year + 1].map((value) => ({ value, label: String(value) }))} />
        {manage ? (
          <Button icon={<PlusOutlined />} onClick={() => setOpen(true)}>
            Add holiday
          </Button>
        ) : null}
      </div>
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={masters.holidays}
        locale={{ emptyText: `No holidays in ${year}.` }}
        columns={[
          { title: 'Date', key: 'date', width: 160, render: (_v, row) => `${formatDisplayDate(row.date)} (${WEEKDAY_LABELS[new Date(`${row.date}T00:00:00Z`).getUTCDay()]!.slice(0, 3)})` },
          { title: 'Holiday', dataIndex: 'name' },
          {
            title: '',
            key: 'delete',
            width: 60,
            render: (_v, row) =>
              manage ? (
                <Button
                  size="small"
                  danger
                  icon={<DeleteOutlined />}
                  aria-label={`Remove ${row.name}`}
                  onClick={() =>
                    void deleteHoliday(row.id)
                      .then(() => {
                        void message.success('Holiday removed.');
                        onChange();
                      })
                      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to remove.')))
                  }
                />
              ) : null,
          },
        ]}
      />
      <SimpleFormModal<{ date: string; name: string }>
        open={open}
        title="Add holiday"
        okText="Add"
        onClose={() => setOpen(false)}
        onSubmit={async (values) => {
          await createHoliday({ date: values.date, name: values.name.trim() });
          void message.success('Holiday added.');
          onChange();
        }}
      >
        <Form.Item name="date" label="Date" rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
        <Form.Item name="name" label="Name" rules={[{ required: true }]}>
          <Input maxLength={120} />
        </Form.Item>
      </SimpleFormModal>
    </div>
  );
}

function RulesTab({ rules, manage, onChange }: { rules: HrRules; manage: boolean; onChange: () => void }) {
  const [form] = Form.useForm<HrRules>();
  const [busy, setBusy] = useState(false);
  useEffect(() => form.setFieldsValue(rules), [form, rules]);
  return (
    <Form
      form={form}
      layout="vertical"
      disabled={!manage}
      className="max-w-2xl"
      onFinish={(values) => {
        setBusy(true);
        void updateRules(values)
          .then(() => {
            void message.success('Attendance rules saved.');
            onChange();
          })
          .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to save the rules.')))
          .finally(() => setBusy(false));
      }}
    >
      <Form.Item name="outOfRadius" label="Punch outside the site radius">
        <Radio.Group
          options={[
            { value: 'EXCEPTION', label: 'Record it and send to HR for review' },
            { value: 'BLOCK', label: 'Block the punch' },
          ]}
        />
      </Form.Item>
      <div className="grid gap-3 sm:grid-cols-3">
        <Form.Item name="shiftStart" label="Shift start" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
        <Form.Item name="shiftEnd" label="Shift end" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
        <Form.Item name="lateGraceMinutes" label="Late after (grace, minutes)" rules={[{ required: true }]}>
          <InputNumber className="w-full" min={0} max={240} />
        </Form.Item>
      </div>
      <Form.Item name="weeklyOffs" label="Weekly offs">
        <Checkbox.Group options={WEEKDAY_LABELS.map((label, index) => ({ value: index, label }))} />
      </Form.Item>
      <Form.Item name="defaultRadiusM" label="Default radius for new sites (m)" rules={[{ required: true }]}>
        <InputNumber min={20} max={10000} />
      </Form.Item>
      <p className="mb-3 text-xs text-slate-500">BRD default: Monday to Friday, 9:00 AM to 6:00 PM. Weekly offs and holidays are not counted as leave days.</p>
      {manage ? (
        <Button type="primary" htmlType="submit" loading={busy}>
          Save rules
        </Button>
      ) : null}
    </Form>
  );
}
