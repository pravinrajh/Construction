import { zodResolver } from '@hookform/resolvers/zod';
import {
  LEAD_SOURCE_LABELS,
  LEAD_SOURCES,
  LEAD_STATUS_LABELS,
  LEAD_STATUSES,
  PROJECT_TYPE_LABELS,
  PROJECT_TYPES,
  leadFormSchema,
  type LeadFormInput,
  type LeadFormValues,
  type LeadOwnerOption,
  type LeadStatus,
} from '@sipl/shared';
import { Button, Input, Select, Upload, type UploadFile } from 'antd';
import { useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';

type LeadFormProps = {
  mode: 'create' | 'edit';
  owners: LeadOwnerOption[];
  defaultValues: LeadFormInput;
  currentStatus: LeadStatus;
  canChangeStatus: boolean;
  submitting: boolean;
  error: string | null;
  onSubmit: (values: LeadFormValues, status: LeadStatus, files: File[]) => Promise<void>;
};

function Field({ label, error, children }: { label: string; error?: string | undefined; children: ReactNode }) {
  return (
    <label className="block text-sm text-slate-700">
      <span className="mb-1 block font-medium">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-red-600">{error}</span> : null}
    </label>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-md border border-slate-200 bg-white p-4 md:p-6">
      <h2 className="mb-4 text-base font-semibold text-[#033956]">{title}</h2>
      <div className="grid gap-4 md:grid-cols-2">{children}</div>
    </section>
  );
}

export function LeadForm({
  mode,
  owners,
  defaultValues,
  currentStatus,
  canChangeStatus,
  submitting,
  error,
  onSubmit,
}: LeadFormProps) {
  const [status, setStatus] = useState<LeadStatus>(currentStatus);
  const [files, setFiles] = useState<UploadFile[]>([]);
  const { control, handleSubmit } = useForm<LeadFormInput, unknown, LeadFormValues>({
    resolver: zodResolver(leadFormSchema),
    defaultValues,
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        void handleSubmit(async (values) => {
          const selected = files.flatMap((file) => (file.originFileObj ? [file.originFileObj] : []));
          await onSubmit(values, status, selected);
        })(event);
      }}
    >
      <Section title="Lead information">
        <Field label="Lead code">
          <Input value={mode === 'create' ? 'Assigned on save' : 'Unchanged after creation'} disabled />
        </Field>
        <Controller
          name="title"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Lead title" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="source"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Lead source" error={fieldState.error?.message}>
              <Select
                className="w-full"
                value={field.value || undefined}
                onChange={field.onChange}
                options={LEAD_SOURCES.map((source) => ({ value: source, label: LEAD_SOURCE_LABELS[source] }))}
              />
            </Field>
          )}
        />
        <Controller
          name="leadDate"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Lead date" error={fieldState.error?.message}>
              <Input {...field} type="date" />
            </Field>
          )}
        />
        <Controller
          name="ownerUserId"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Lead owner" error={fieldState.error?.message}>
              <Select
                className="w-full"
                showSearch
                optionFilterProp="label"
                value={field.value || undefined}
                onChange={field.onChange}
                options={owners.map((owner) => ({ value: owner.id, label: `${owner.name} (${owner.email})` }))}
              />
            </Field>
          )}
        />
        <Field label="Lead status">
          {mode === 'create' || !canChangeStatus ? (
            <Input value={LEAD_STATUS_LABELS[currentStatus]} disabled />
          ) : (
            <Select
              className="w-full"
              value={status}
              onChange={(value) => {
                setStatus(value);
              }}
              options={LEAD_STATUSES.map((item) => ({ value: item, label: LEAD_STATUS_LABELS[item] }))}
            />
          )}
        </Field>
      </Section>

      <Section title="Client information">
        <Controller
          name="companyName"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Company name" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="contactPerson"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Contact person" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="designation"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Designation" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="email"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Email" error={fieldState.error?.message}>
              <Input {...field} type="email" />
            </Field>
          )}
        />
        <Controller
          name="mobile"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Mobile number" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="alternateNumber"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Alternate number" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
      </Section>

      <Section title="Project information">
        <Controller
          name="projectName"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Project name" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="projectLocation"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Project location" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="city"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="City" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="state"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="State" error={fieldState.error?.message}>
              <Input {...field} />
            </Field>
          )}
        />
        <Controller
          name="projectType"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Project type" error={fieldState.error?.message}>
              <Select
                className="w-full"
                value={field.value || undefined}
                onChange={field.onChange}
                options={PROJECT_TYPES.map((type) => ({ value: type, label: PROJECT_TYPE_LABELS[type] }))}
              />
            </Field>
          )}
        />
        <Controller
          name="expectedValue"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Expected project value (INR)" error={fieldState.error?.message}>
              <Input {...field} inputMode="decimal" />
            </Field>
          )}
        />
        <Controller
          name="interiorScope"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Interior scope" error={fieldState.error?.message}>
              <Input.TextArea {...field} rows={2} />
            </Field>
          )}
        />
        <Controller
          name="mepScope"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="MEP scope" error={fieldState.error?.message}>
              <Input.TextArea {...field} rows={2} />
            </Field>
          )}
        />
        <Controller
          name="hvacScope"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="HVAC scope" error={fieldState.error?.message}>
              <Input.TextArea {...field} rows={2} />
            </Field>
          )}
        />
        <Controller
          name="expectedClosureDate"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Expected closure date" error={fieldState.error?.message}>
              <Input {...field} type="date" />
            </Field>
          )}
        />
        <div className="md:col-span-2">
          <Controller
            name="scopeDescription"
            control={control}
            render={({ field, fieldState }) => (
              <Field label="Scope description" error={fieldState.error?.message}>
                <Input.TextArea {...field} rows={3} />
              </Field>
            )}
          />
        </div>
      </Section>

      <Section title="Additional information">
        <Controller
          name="nextFollowUpDate"
          control={control}
          render={({ field, fieldState }) => (
            <Field label="Next follow-up date" error={fieldState.error?.message}>
              <Input {...field} type="date" />
            </Field>
          )}
        />
        <div className="md:col-span-2">
          <Controller
            name="remarks"
            control={control}
            render={({ field, fieldState }) => (
              <Field label="Remarks" error={fieldState.error?.message}>
                <Input.TextArea {...field} rows={3} />
              </Field>
            )}
          />
        </div>
        <div className="md:col-span-2">
          <Field label="Attachments">
            <Upload
              multiple
              beforeUpload={() => false}
              fileList={files}
              onChange={({ fileList }) => {
                setFiles(fileList);
              }}
            >
              <Button>Add files</Button>
            </Upload>
            <span className="mt-2 block text-xs text-slate-500">PDF, image, Word, or Excel. 10 MB each. Uploaded after the lead is saved.</span>
          </Field>
        </div>
      </Section>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="primary" htmlType="submit" loading={submitting}>
          {mode === 'create' ? 'Create lead' : 'Save changes'}
        </Button>
      </div>
    </form>
  );
}
