import type { ProjectDetailsInput, ProjectView } from '@sipl/shared';
import { Alert, Form, Input, InputNumber, Modal, Select, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInr, todayIso } from '@/modules/leads/format';
import { createProject, fetchProjectPeople, updateProject, type Person } from '@/modules/projects/services/project-api';

type Values = {
  name: string;
  clientContact?: string | undefined;
  clientEmail?: string | undefined;
  clientMobile?: string | undefined;
  siteAddress: string;
  city?: string | undefined;
  state?: string | undefined;
  startDate: string;
  endDate: string;
  paymentTerms?: string | undefined;
  advancePercent?: string | undefined;
  retentionPercent?: string | undefined;
  defectLiabilityMonths?: number | null | undefined;
  commercialNotes?: string | undefined;
  projectHeadId?: string | undefined;
  projectManagerId?: string | undefined;
  siteEngineerIds?: string[] | undefined;
};

const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);
const PERCENT = { pattern: /^\d{1,3}(\.\d{1,2})?$/, message: 'Enter a percentage like 10 or 7.5.' };

export type TenderSeed = {
  tenderId: string;
  tenderCode: string;
  title: string;
  clientName: string;
  contactPerson: string | null;
  finalLabel: string;
  finalSubtotal: string;
};

/** Create a project from a won tender, or edit an existing project's details and commercial terms. */
export function ProjectFormModal({
  open,
  seed,
  project,
  onClose,
  onSaved,
}: {
  open: boolean;
  seed?: TenderSeed | undefined;
  project?: ProjectView | undefined;
  onClose: () => void;
  onSaved: (projectId: string) => void;
}) {
  const [form] = Form.useForm<Values>();
  const [people, setPeople] = useState<Person[]>([]);
  const [saving, setSaving] = useState(false);
  const creating = !project;
  const head = Form.useWatch('projectHeadId', form);
  const manager = Form.useWatch('projectManagerId', form);
  const engineers = Form.useWatch('siteEngineerIds', form) ?? [];

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    void fetchProjectPeople()
      .then(setPeople)
      .catch(() => undefined);
    if (project) {
      form.setFieldsValue({
        name: project.name,
        clientContact: project.clientContact ?? undefined,
        clientEmail: project.clientEmail ?? undefined,
        clientMobile: project.clientMobile ?? undefined,
        siteAddress: project.siteAddress,
        city: project.city ?? undefined,
        state: project.state ?? undefined,
        startDate: project.startDate,
        endDate: project.endDate,
        paymentTerms: project.paymentTerms ?? undefined,
        advancePercent: project.advancePercent?.replace(/\.00$/, '') ?? undefined,
        retentionPercent: project.retentionPercent?.replace(/\.00$/, '') ?? undefined,
        defectLiabilityMonths: project.defectLiabilityMonths,
        commercialNotes: project.commercialNotes ?? undefined,
      });
    } else if (seed) {
      form.setFieldsValue({ name: seed.title, clientContact: seed.contactPerson ?? undefined, startDate: todayIso(), defectLiabilityMonths: 12 });
    }
  }, [open, project, seed, form]);

  const options = (exclude: Array<string | undefined>) =>
    people.filter((person) => !exclude.includes(person.id)).map((person) => ({ value: person.id, label: `${person.name} · ${person.email}` }));

  return (
    <Modal
      open={open}
      width={820}
      title={creating ? `Create project from ${seed?.tenderCode}` : `Edit ${project?.code}`}
      okText={creating ? 'Create project' : 'Save changes'}
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setSaving(true);
          const details: ProjectDetailsInput = {
            name: values.name.trim(),
            clientContact: clean(values.clientContact),
            clientEmail: clean(values.clientEmail),
            clientMobile: clean(values.clientMobile),
            siteAddress: values.siteAddress.trim(),
            city: clean(values.city),
            state: clean(values.state),
            startDate: values.startDate,
            endDate: values.endDate,
            paymentTerms: clean(values.paymentTerms),
            advancePercent: clean(values.advancePercent),
            retentionPercent: clean(values.retentionPercent),
            defectLiabilityMonths: values.defectLiabilityMonths ?? null,
            commercialNotes: clean(values.commercialNotes),
          };
          try {
            if (creating && seed) {
              const created = await createProject({
                ...details,
                tenderId: seed.tenderId,
                projectHeadId: values.projectHeadId ?? '',
                projectManagerId: values.projectManagerId ?? '',
                siteEngineerIds: values.siteEngineerIds ?? [],
              });
              void message.success(`Project ${created.code} created as draft.`);
              onSaved(created.id);
            } else if (project) {
              await updateProject(project.id, details);
              void message.success('Project updated.');
              onSaved(project.id);
            }
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the project.'));
          } finally {
            setSaving(false);
          }
        });
      }}
    >
      {creating && seed ? (
        <Alert
          className="mb-4"
          type="info"
          showIcon
          title={`${seed.clientName} · contract value ${formatInr(seed.finalSubtotal)} before tax`}
          description={`Carried from the ${seed.finalLabel} quotation with its package breakdown. The project starts as a draft and goes for setup approval.`}
        />
      ) : null}
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="name" label="Project name" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={200} />
        </Form.Item>

        {creating ? (
          <section className="form-section">
            <h3>Project team</h3>
            <div className="grid gap-x-3 md:grid-cols-2">
              <Form.Item name="projectHeadId" label="Project Head" rules={[{ required: true, message: 'Choose the Project Head.' }]}>
                <Select showSearch optionFilterProp="label" options={options([manager, ...engineers])} />
              </Form.Item>
              <Form.Item name="projectManagerId" label="Project Manager" rules={[{ required: true, message: 'Choose the Project Manager.' }]}>
                <Select showSearch optionFilterProp="label" options={options([head, ...engineers])} />
              </Form.Item>
            </div>
            <Form.Item
              name="siteEngineerIds"
              label="Site Engineers"
              rules={[{ required: true, type: 'array', min: 1, message: 'Assign at least one Site Engineer.' }]}
            >
              <Select mode="multiple" showSearch optionFilterProp="label" options={options([head, manager])} />
            </Form.Item>
          </section>
        ) : null}

        <section className="form-section">
          <h3>Site and client</h3>
          <Form.Item name="siteAddress" label="Site address" rules={[{ required: true, min: 3, message: 'Enter the site address.' }]}>
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
          <div className="grid gap-x-3 md:grid-cols-3">
            <Form.Item name="city" label="City">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="state" label="State">
              <Input maxLength={100} />
            </Form.Item>
            <Form.Item name="clientContact" label="Client contact">
              <Input maxLength={150} />
            </Form.Item>
            <Form.Item name="clientEmail" label="Client email" rules={[{ type: 'email', message: 'Enter a valid email.' }]}>
              <Input maxLength={255} />
            </Form.Item>
            <Form.Item name="clientMobile" label="Client mobile">
              <Input maxLength={30} />
            </Form.Item>
          </div>
        </section>

        <section className="form-section">
          <h3>Schedule and commercial terms</h3>
          <div className="grid gap-x-3 md:grid-cols-3">
            <Form.Item name="startDate" label="Start date" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="Planned end date"
              dependencies={['startDate']}
              rules={[
                { required: true, message: 'Enter the planned end date.' },
                ({ getFieldValue }) => ({
                  validator: (_rule, value: string | undefined) =>
                    !value || value >= getFieldValue('startDate') ? Promise.resolve() : Promise.reject(new Error('End date is before the start date.')),
                }),
              ]}
            >
              <Input type="date" />
            </Form.Item>
            <Form.Item name="defectLiabilityMonths" label="Defect liability (months)">
              <InputNumber min={0} max={120} className="w-full" />
            </Form.Item>
            <Form.Item name="advancePercent" label="Advance %" rules={[PERCENT]}>
              <Input inputMode="decimal" />
            </Form.Item>
            <Form.Item name="retentionPercent" label="Retention %" rules={[PERCENT]}>
              <Input inputMode="decimal" />
            </Form.Item>
          </div>
          <Form.Item name="paymentTerms" label="Payment terms">
            <Input.TextArea rows={2} maxLength={5000} placeholder="e.g. 30% advance, RA bills monthly, balance on handover" />
          </Form.Item>
          <Form.Item name="commercialNotes" label="Other commercial notes">
            <Input.TextArea rows={2} maxLength={5000} />
          </Form.Item>
        </section>
      </Form>
    </Modal>
  );
}
