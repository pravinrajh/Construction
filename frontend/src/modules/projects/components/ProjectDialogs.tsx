import {
  PROJECT_ROLE_LABELS,
  PROJECT_ROLES,
  RISK_LEVELS,
  RISK_STATUSES,
  type MilestoneView,
  type ProjectRole,
  type RiskLevel,
  type RiskStatus,
  type RiskView,
} from '@sipl/shared';
import { Form, Input, InputNumber, Modal, Select, Slider, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { todayIso } from '@/modules/leads/format';
import type { Person } from '@/modules/projects/services/project-api';

const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);
const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();

async function run(work: () => Promise<unknown>, done: () => void, failure: string, success?: string) {
  try {
    await work();
    if (success) void message.success(success);
    done();
  } catch (reason) {
    void message.error(readApiError(reason, failure));
  }
}

/** Remarks prompt used for approval decisions and status changes. */
export function RemarksModal({
  open,
  title,
  okText,
  danger = false,
  required,
  label,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  okText: string;
  danger?: boolean;
  required: boolean;
  label: string;
  onClose: () => void;
  onSubmit: (remarks: string | null) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ remarks?: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) form.resetFields();
  }, [open, form]);
  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      okButtonProps={{ danger }}
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          await run(() => onSubmit(clean(values.remarks)), onClose, 'Unable to save.');
          setBusy(false);
        });
      }}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="remarks" label={label} rules={[{ required, message: `${label} are required.` }]}>
          <Input.TextArea rows={3} maxLength={2000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function TeamAssignModal({
  open,
  people,
  onClose,
  onSubmit,
}: {
  open: boolean;
  people: Person[];
  onClose: () => void;
  onSubmit: (input: { userId: string; role: ProjectRole; validFrom: string | null; validTo: string | null }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ userId: string; role: ProjectRole; validFrom?: string; validTo?: string }>();
  const role = Form.useWatch('role', form);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ role: 'SITE_ENGINEER', validFrom: todayIso() });
  }, [open, form]);
  return (
    <Modal
      open={open}
      title="Assign to project team"
      okText="Assign"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          await run(
            () => onSubmit({ userId: values.userId, role: values.role, validFrom: clean(values.validFrom), validTo: clean(values.validTo) }),
            onClose,
            'Unable to assign.',
            'Team updated.',
          );
          setBusy(false);
        });
      }}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="role" label="Role" rules={[{ required: true }]}>
          <Select options={PROJECT_ROLES.map((value) => ({ value, label: PROJECT_ROLE_LABELS[value] }))} />
        </Form.Item>
        <Form.Item name="userId" label="Person" rules={[{ required: true, message: 'Choose a person.' }]}>
          <Select showSearch optionFilterProp="label" options={people.map((person) => ({ value: person.id, label: `${person.name} · ${person.email}` }))} />
        </Form.Item>
        {role === 'SITE_ENGINEER' ? (
          <div className="grid gap-x-3 md:grid-cols-2">
            <Form.Item name="validFrom" label="From">
              <Input type="date" min={todayIso()} />
            </Form.Item>
            <Form.Item name="validTo" label="Until (optional)">
              <Input type="date" />
            </Form.Item>
          </div>
        ) : (
          <p className="text-sm text-slate-600">
            The {PROJECT_ROLE_LABELS[role ?? 'PROJECT_MANAGER']} seat holds one person. The current holder&apos;s assignment ends today and this
            person takes over immediately. The history is kept.
          </p>
        )}
      </Form>
    </Modal>
  );
}

export function MilestoneModal({
  open,
  milestone,
  onClose,
  onSubmit,
}: {
  open: boolean;
  milestone?: MilestoneView | undefined;
  onClose: () => void;
  onSubmit: (input: { name: string; plannedStart: string; plannedEnd: string; weight: number; notes: string | null }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ name: string; plannedStart: string; plannedEnd: string; weight: number; notes?: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(
      milestone
        ? { name: milestone.name, plannedStart: milestone.plannedStart, plannedEnd: milestone.plannedEnd, weight: milestone.weight, notes: milestone.notes ?? '' }
        : { weight: 1, plannedStart: todayIso() },
    );
  }, [open, milestone, form]);
  return (
    <Modal
      open={open}
      title={milestone ? `Edit milestone` : 'Add milestone'}
      okText="Save"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          await run(() => onSubmit({ ...values, notes: clean(values.notes) }), onClose, 'Unable to save the milestone.', 'Milestone saved.');
          setBusy(false);
        });
      }}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="name" label="Milestone" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={200} placeholder="e.g. False ceiling complete" />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-3">
          <Form.Item name="plannedStart" label="Planned start" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="plannedEnd" label="Planned end" rules={[{ required: true }]}>
            <Input type="date" />
          </Form.Item>
          <Form.Item name="weight" label="Weight" tooltip="Share of overall progress. A milestone with weight 3 counts three times as much as weight 1.">
            <InputNumber min={1} max={100} className="w-full" />
          </Form.Item>
        </div>
        <Form.Item name="notes" label="Notes">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function ProgressModal({
  open,
  milestone,
  onClose,
  onSubmit,
}: {
  open: boolean;
  milestone?: MilestoneView | undefined;
  onClose: () => void;
  onSubmit: (input: { progress: number; actualEnd: string | null }) => Promise<unknown>;
}) {
  const [progress, setProgress] = useState(0);
  const [actualEnd, setActualEnd] = useState(todayIso());
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open && milestone) {
      setProgress(milestone.progress);
      setActualEnd(milestone.actualEnd ?? todayIso());
    }
  }, [open, milestone]);
  return (
    <Modal
      open={open}
      title={`Update progress · ${milestone?.name ?? ''}`}
      okText="Save progress"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        setBusy(true);
        void run(() => onSubmit({ progress, actualEnd: progress === 100 ? actualEnd : null }), onClose, 'Unable to save progress.', 'Progress saved.').finally(
          () => setBusy(false),
        );
      }}
    >
      <div className="flex items-center gap-4">
        <Slider className="flex-1" min={0} max={100} step={5} value={progress} onChange={setProgress} />
        <InputNumber min={0} max={100} value={progress} onChange={(value) => setProgress(value ?? 0)} addonAfter="%" />
      </div>
      {progress === 100 ? (
        <label className="mt-3 flex flex-col gap-1 text-sm">
          Completed on
          <Input type="date" max={todayIso()} value={actualEnd} onChange={(event) => setActualEnd(event.target.value)} />
        </label>
      ) : null}
    </Modal>
  );
}

type RiskValues = {
  title: string;
  description?: string;
  severity: RiskLevel;
  likelihood: RiskLevel;
  mitigation?: string;
  ownerUserId: string;
  status: RiskStatus;
};

export function RiskModal({
  open,
  risk,
  people,
  onClose,
  onSubmit,
}: {
  open: boolean;
  risk?: RiskView | undefined;
  people: Person[];
  onClose: () => void;
  onSubmit: (input: Omit<RiskValues, 'description' | 'mitigation'> & { description: string | null; mitigation: string | null }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<RiskValues>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(
      risk
        ? {
            title: risk.title,
            description: risk.description ?? '',
            severity: risk.severity,
            likelihood: risk.likelihood,
            mitigation: risk.mitigation ?? '',
            ownerUserId: risk.owner.id,
            status: risk.status,
          }
        : { severity: 'MEDIUM', likelihood: 'MEDIUM', status: 'OPEN' },
    );
  }, [open, risk, form]);
  const levels = RISK_LEVELS.map((value) => ({ value, label: titleCase(value) }));
  return (
    <Modal
      open={open}
      title={risk ? 'Update risk' : 'Raise a risk'}
      okText="Save"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          await run(
            () => onSubmit({ ...values, description: clean(values.description), mitigation: clean(values.mitigation) }),
            onClose,
            'Unable to save the risk.',
            'Risk register updated.',
          );
          setBusy(false);
        });
      }}
    >
      <Form form={form} layout="vertical">
        <Form.Item name="title" label="Risk" rules={[{ required: true, min: 3 }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={2} maxLength={2000} />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-3">
          <Form.Item name="severity" label="Impact" rules={[{ required: true }]}>
            <Select options={levels} />
          </Form.Item>
          <Form.Item name="likelihood" label="Likelihood" rules={[{ required: true }]}>
            <Select options={levels} />
          </Form.Item>
          <Form.Item name="status" label="Status" rules={[{ required: true }]}>
            <Select options={RISK_STATUSES.map((value) => ({ value, label: titleCase(value) }))} />
          </Form.Item>
        </div>
        <Form.Item name="ownerUserId" label="Owner" rules={[{ required: true, message: 'Choose who owns this risk.' }]}>
          <Select showSearch optionFilterProp="label" options={people.map((person) => ({ value: person.id, label: person.name }))} />
        </Form.Item>
        <Form.Item name="mitigation" label="Mitigation">
          <Input.TextArea rows={2} maxLength={2000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
