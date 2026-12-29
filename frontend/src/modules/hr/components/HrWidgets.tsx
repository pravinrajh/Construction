import type { AttendanceMonth, LeaveBalance, LeaveInput, LeaveTypeView } from '@sipl/shared';
import { Button, Checkbox, Form, Input, Modal, Select, Table } from 'antd';
import { useEffect, useState } from 'react';
import { DayStatusPill, PunchPill } from '@/components/common/HrPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, todayIso } from '@/modules/leads/format';

export const monthOf = (date: string) => date.slice(0, 7);
export function shiftMonth(month: string, delta: number): string {
  const [year, value] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year!, value! - 1 + delta, 1));
  return next.toISOString().slice(0, 7);
}
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
export const days = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(1));

/** Month header with previous / next buttons. */
export function MonthSwitch({ month, onChange }: { month: string; onChange: (month: string) => void }) {
  return (
    <span className="flex items-center gap-2">
      <Button size="small" aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))}>
        ‹
      </Button>
      <strong className="min-w-36 text-center">{monthLabel(month)}</strong>
      <Button size="small" aria-label="Next month" disabled={month >= monthOf(todayIso())} onClick={() => onChange(shiftMonth(month, 1))}>
        ›
      </Button>
    </span>
  );
}

/** Day-by-day attendance with totals and the month's punch log. */
export function AttendanceMonthView({ data, showPunches = true, showTotals = true }: { data: AttendanceMonth | null; showPunches?: boolean; showTotals?: boolean }) {
  const visible = (data?.days ?? []).filter((day) => day.status !== 'NOT_EMPLOYED' && day.status !== 'UPCOMING');
  const totals = data?.totals;
  return (
    <div className="space-y-3">
      {showTotals && totals ? (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="package-tag">Present {totals.present}</span>
          <span className="package-tag">Late {totals.late}</span>
          <span className="package-tag">Absent {totals.absent}</span>
          <span className="package-tag">Leave {totals.onLeave}</span>
          <span className="package-tag">Missed punch-out {totals.missedOut}</span>
          <span className="package-tag">Pending review {totals.pendingReview}</span>
          <span className="package-tag">Hours {totals.hours}</span>
        </div>
      ) : null}
      <Table
        size="small"
        rowKey="date"
        loading={data === null}
        dataSource={[...visible].reverse()}
        pagination={false}
        scroll={{ x: 640, y: 420 }}
        columns={[
          { title: 'Date', key: 'date', width: 130, render: (_v, day) => `${weekday(day.date)} ${formatDisplayDate(day.date)}` },
          {
            title: 'Status',
            key: 'status',
            width: 190,
            render: (_v, day) => (
              <span className="flex flex-col gap-1">
                <DayStatusPill status={day.status} late={day.late} leave={day.leave} />
                {day.holiday ? <span className="text-xs text-slate-500">{day.holiday}</span> : null}
              </span>
            ),
          },
          { title: 'In', key: 'in', width: 70, render: (_v, day) => day.firstIn ?? '—' },
          { title: 'Out', key: 'out', width: 70, render: (_v, day) => day.lastOut ?? '—' },
          { title: 'Hours', key: 'hours', width: 70, align: 'right', render: (_v, day) => (day.hours === null ? '—' : day.hours.toFixed(2)) },
          {
            title: 'Notes',
            key: 'notes',
            render: (_v, day) =>
              [day.regularised ? 'Regularised' : null, day.lateByMinutes > 0 ? `${day.lateByMinutes} min late` : null, day.sites.length ? day.sites.join(', ') : null]
                .filter(Boolean)
                .join(' · ') || '—',
          },
        ]}
      />
      {showPunches && data && data.punches.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Punch log ({data.punches.length})</summary>
          <Table
            size="small"
            rowKey="id"
            className="mt-2"
            dataSource={data.punches}
            pagination={{ pageSize: 10 }}
            columns={[
              { title: 'When', key: 'when', render: (_v, row) => `${formatDisplayDate(row.workDate)} ${row.time}` },
              { title: 'Type', dataIndex: 'type' },
              { title: 'Site', key: 'site', render: (_v, row) => row.site?.code ?? '—' },
              { title: 'Distance', key: 'distance', render: (_v, row) => (row.distanceM === null ? '—' : `${row.distanceM} m`) },
              { title: 'Check', key: 'status', render: (_v, row) => <PunchPill status={row.status} /> },
              { title: 'Note', key: 'note', render: (_v, row) => row.remarks ?? row.exceptionReason ?? '' },
            ]}
          />
        </details>
      ) : null}
    </div>
  );
}

export function BalanceStrip({ balances }: { balances: LeaveBalance[] }) {
  if (balances.length === 0) return <p className="text-sm text-slate-500">No leave types are set up yet.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {balances.map((balance) => (
        <div key={balance.leaveType.id} className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {balance.leaveType.code} · {balance.leaveType.name}
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-800">{balance.unlimited ? '∞' : days(balance.available ?? 0)}</div>
          <div className="text-xs text-slate-500">
            {balance.unlimited ? 'No quota' : `of ${days(balance.entitlement)} in ${balance.year}`} · taken {days(balance.taken)}
            {balance.pending > 0 ? ` · ${days(balance.pending)} pending` : ''}
          </div>
        </div>
      ))}
    </div>
  );
}

type LeaveForm = { leaveTypeId: string; fromDate: string; toDate: string; halfDay?: boolean; reason: string; employeeId?: string };

/** Apply for leave; HR can pass a list of employees to apply on someone's behalf. */
export function LeaveModal({
  open,
  leaveTypes,
  employees,
  onClose,
  onSubmit,
}: {
  open: boolean;
  leaveTypes: LeaveTypeView[];
  employees?: { id: string; label: string }[];
  onClose: () => void;
  onSubmit: (input: LeaveInput & { employeeId?: string }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<LeaveForm>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const typeId = Form.useWatch('leaveTypeId', form);
  const from = Form.useWatch('fromDate', form);
  const to = Form.useWatch('toDate', form);
  const type = leaveTypes.find((item) => item.id === typeId);
  useEffect(() => {
    if (open) {
      form.resetFields();
      setError(null);
    }
  }, [open, form]);
  return (
    <Modal
      open={open}
      title={employees ? 'Record leave for an employee' : 'Apply for leave'}
      okText="Submit"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          setError(null);
          try {
            await onSubmit({
              leaveTypeId: values.leaveTypeId,
              fromDate: values.fromDate,
              toDate: values.toDate,
              halfDay: Boolean(values.halfDay),
              reason: values.reason.trim(),
              ...(values.employeeId ? { employeeId: values.employeeId } : {}),
            });
            onClose();
          } catch (reason) {
            setError(readApiError(reason, 'Unable to submit the leave request.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical">
        {employees ? (
          <Form.Item name="employeeId" label="Employee" rules={[{ required: true, message: 'Choose the employee.' }]}>
            <Select showSearch optionFilterProp="label" options={employees.map((item) => ({ value: item.id, label: item.label }))} />
          </Form.Item>
        ) : null}
        <Form.Item name="leaveTypeId" label="Leave type" rules={[{ required: true, message: 'Choose a leave type.' }]}>
          <Select options={leaveTypes.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))} />
        </Form.Item>
        <div className="grid gap-3 sm:grid-cols-2">
          <Form.Item name="fromDate" label="From" rules={[{ required: true, message: 'Enter the first day.' }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="toDate" label="To" rules={[{ required: true, message: 'Enter the last day.' }]}>
            <Input type="date" min={from} />
          </Form.Item>
        </div>
        {type?.allowHalfDay && from && from === to ? (
          <Form.Item name="halfDay" valuePropName="checked">
            <Checkbox>Half day</Checkbox>
          </Form.Item>
        ) : null}
        <Form.Item name="reason" label="Reason" rules={[{ required: true, min: 3, message: 'Give a reason.' }]}>
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
        <p className="text-xs text-slate-500">Weekly offs and company holidays inside the dates are not counted.</p>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </Form>
    </Modal>
  );
}

/** A small modal form with date fields and optional text, for HR actions. */
export function SimpleFormModal<T extends Record<string, unknown>>({
  open,
  title,
  okText,
  danger,
  children,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  okText: string;
  danger?: boolean;
  children: React.ReactNode;
  onClose: () => void;
  onSubmit: (values: T) => Promise<unknown>;
}) {
  const [form] = Form.useForm<T>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      form.resetFields();
      setError(null);
    }
  }, [open, form]);
  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      okButtonProps={{ danger: danger ?? false }}
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          setError(null);
          try {
            await onSubmit(values);
            onClose();
          } catch (reason) {
            setError(readApiError(reason, 'Unable to save.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical">
        {children}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
      </Form>
    </Modal>
  );
}
