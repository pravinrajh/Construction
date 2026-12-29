import { WORK_PACKAGE_LABELS, WORK_PACKAGES, type BoqLineView, type BoqNewLineInput, type BoqSourceLines, type MaterialView, type WorkPackage } from '@sipl/shared';
import { Alert, Checkbox, Form, Input, Modal, Radio, Select, Table, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInr, todayIso } from '@/modules/leads/format';
import { fetchMaterials } from '@/modules/materials/services/master-api';
import { fetchBoqSource } from '@/modules/boq/services/boq-api';

const QTY = /^\d{1,10}(\.\d{1,3})?$/;
const RATE = /^\d{1,12}(\.\d{1,2})?$/;
const clean = (value: string | undefined | null) => (value && value.trim().length > 0 ? value.trim() : null);

/** Searches the active material catalogue. Remembers the materials it has shown so labels stay readable. */
export function MaterialPicker({
  value,
  onChange,
  placeholder = 'Search the material catalogue',
}: {
  value?: string | undefined;
  onChange?: (value: string, material: MaterialView | undefined) => void;
  placeholder?: string;
}) {
  const [options, setOptions] = useState<MaterialView[]>([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  const search = (term: string) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setLoading(true);
      const params: Record<string, string | number> = { status: 'ACTIVE', pageSize: 30 };
      if (term.trim()) params.q = term.trim();
      void fetchMaterials(params)
        .then((result) => setOptions(result.materials))
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 250);
  };

  useEffect(() => {
    search('');
    return () => window.clearTimeout(timer.current);
  }, []);

  return (
    <Select
      showSearch
      {...(value === undefined ? {} : { value })}
      placeholder={placeholder}
      filterOption={false}
      loading={loading}
      onSearch={search}
      notFoundContent={loading ? 'Searching…' : 'No active material matches. Add it to the material master first.'}
      options={options.map((item) => ({
        value: item.id,
        label: `${item.code} · ${item.description}${item.specification ? ` (${item.specification})` : ''} · ${item.uom}`,
      }))}
      onChange={(id: string) => onChange?.(id, options.find((item) => item.id === id))}
      popupMatchSelectWidth={false}
      style={{ width: '100%' }}
    />
  );
}

export function AddLineModal({
  open,
  allowZero,
  onClose,
  onSubmit,
}: {
  open: boolean;
  allowZero: boolean;
  onClose: () => void;
  onSubmit: (input: BoqNewLineInput) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ package: WorkPackage; materialId: string; description?: string; specification?: string; quantity: string; rate: string; remarks?: string }>();
  const [unit, setUnit] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ package: 'INTERIOR', rate: '0' });
    setUnit(null);
  }, [open, form]);
  return (
    <Modal
      open={open}
      width={720}
      title="Add BOQ line"
      okText="Add line"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          try {
            await onSubmit({
              package: values.package,
              materialId: values.materialId,
              description: clean(values.description),
              specification: clean(values.specification),
              quantity: values.quantity,
              rate: values.rate,
              remarks: clean(values.remarks),
            });
            onClose();
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to add the line.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="package" label="Package" rules={[{ required: true }]}>
          <Radio.Group optionType="button" options={WORK_PACKAGES.map((value) => ({ value, label: WORK_PACKAGE_LABELS[value] }))} />
        </Form.Item>
        <Form.Item name="materialId" label="Material" rules={[{ required: true, message: 'Choose a material from the catalogue.' }]}>
          <MaterialPicker
            onChange={(id, material) => {
              form.setFieldValue('materialId', id);
              setUnit(material?.uom ?? null);
              if (material) {
                form.setFieldsValue({ description: material.description, specification: material.specification ?? '' });
              }
            }}
          />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item name="description" label="Line description" extra="Defaults to the material description.">
            <Input maxLength={500} />
          </Form.Item>
          <Form.Item name="specification" label="Specification">
            <Input maxLength={1000} />
          </Form.Item>
          <Form.Item
            name="quantity"
            label={`Quantity${unit ? ` (${unit})` : ''}`}
            rules={[
              { required: true, message: 'Enter the quantity.' },
              { pattern: QTY, message: 'Up to 3 decimals.' },
              { validator: (_r, value: string) => (allowZero || Number(value) > 0 ? Promise.resolve() : Promise.reject(new Error('Must be above 0.'))) },
            ]}
          >
            <Input inputMode="decimal" />
          </Form.Item>
          <Form.Item name="rate" label="Rate (₹)" rules={[{ required: true }, { pattern: RATE, message: 'Up to 2 decimals.' }]}>
            <Input inputMode="decimal" />
          </Form.Item>
        </div>
        <Form.Item name="remarks" label="Remarks">
          <Input maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function EditLineModal({
  open,
  line,
  allowZero,
  onClose,
  onSubmit,
}: {
  open: boolean;
  line?: BoqLineView | undefined;
  allowZero: boolean;
  onClose: () => void;
  onSubmit: (input: { description: string; specification: string | null; quantity: string; rate: string; remarks: string | null }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ description: string; specification?: string; quantity: string; rate: string; remarks?: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || !line) return;
    form.resetFields();
    form.setFieldsValue({
      description: line.description,
      specification: line.specification ?? '',
      quantity: line.quantity.replace(/\.?0+$/, ''),
      rate: line.rate,
      remarks: line.remarks ?? '',
    });
  }, [open, line, form]);
  return (
    <Modal
      open={open}
      title={`Edit item ${line?.itemNo ?? ''} · ${line?.material?.code ?? ''}`}
      okText="Save"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          try {
            await onSubmit({ ...values, specification: clean(values.specification), remarks: clean(values.remarks) });
            onClose();
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save the line.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      {line?.previous ? (
        <Alert
          className="mb-3"
          type="info"
          showIcon
          title={`Previously approved: ${Number(line.previous.quantity)} ${line.uom} at ${formatInr(line.previous.rate)}`}
          description={allowZero ? 'To drop this item, set the quantity to 0. Approved items cannot be deleted.' : undefined}
        />
      ) : null}
      <Form form={form} layout="vertical">
        <Form.Item name="description" label="Description" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={500} />
        </Form.Item>
        <Form.Item name="specification" label="Specification">
          <Input maxLength={1000} />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-2">
          <Form.Item
            name="quantity"
            label={`Quantity (${line?.uom ?? ''})`}
            rules={[
              { required: true },
              { pattern: QTY, message: 'Up to 3 decimals.' },
              { validator: (_r, value: string) => (allowZero || Number(value) > 0 ? Promise.resolve() : Promise.reject(new Error('Must be above 0.'))) },
            ]}
          >
            <Input inputMode="decimal" />
          </Form.Item>
          <Form.Item name="rate" label="Rate (₹)" rules={[{ required: true }, { pattern: RATE, message: 'Up to 2 decimals.' }]}>
            <Input inputMode="decimal" />
          </Form.Item>
        </div>
        <Form.Item name="remarks" label="Remarks">
          <Input maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

type SourceRow = BoqSourceLines['lines'][number] & { key: number; include: boolean; materialId?: string | undefined };

/** Starts the baseline, either empty or from the Final quotation lines mapped to catalogue materials. */
export function StartBaselineModal({
  open,
  projectId,
  onClose,
  onSubmit,
}: {
  open: boolean;
  projectId: string;
  onClose: () => void;
  onSubmit: (lines: BoqNewLineInput[]) => Promise<unknown>;
}) {
  const [mode, setMode] = useState<'QUOTATION' | 'EMPTY'>('QUOTATION');
  const [source, setSource] = useState<BoqSourceLines | null>(null);
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode('QUOTATION');
    void fetchBoqSource(projectId)
      .then((result) => {
        setSource(result);
        setRows(result.lines.map((line, index) => ({ ...line, key: index, include: true })));
        if (result.lines.length === 0) setMode('EMPTY');
      })
      .catch(() => setMode('EMPTY'));
  }, [open, projectId]);

  const included = rows.filter((row) => row.include);
  const unmapped = included.filter((row) => !row.materialId).length;

  return (
    <Modal
      open={open}
      width={1080}
      title="Start the baseline BOQ"
      okText={mode === 'EMPTY' ? 'Start empty baseline' : `Create baseline with ${included.length} line${included.length === 1 ? '' : 's'}`}
      okButtonProps={{ disabled: mode === 'QUOTATION' && (included.length === 0 || unmapped > 0) }}
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        setBusy(true);
        const lines: BoqNewLineInput[] =
          mode === 'EMPTY'
            ? []
            : included.map((row) => ({
                package: row.package,
                materialId: row.materialId ?? '',
                description: row.description,
                specification: null,
                quantity: row.quantity.replace(/\.?0+$/, '') || '0',
                rate: row.rate,
                remarks: null,
              }));
        void onSubmit(lines)
          .then(() => onClose())
          .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to start the baseline.')))
          .finally(() => setBusy(false));
      }}
    >
      <Radio.Group
        className="mb-3"
        value={mode}
        onChange={(event) => setMode(event.target.value as 'QUOTATION' | 'EMPTY')}
        options={[
          { value: 'QUOTATION', label: `From the ${source?.quotation?.label ?? 'Final'} quotation`, disabled: (source?.lines.length ?? 0) === 0 },
          { value: 'EMPTY', label: 'Empty — add lines one by one' },
        ]}
      />
      {mode === 'QUOTATION' ? (
        <>
          <p className="mb-2 text-sm text-slate-600">
            Pick the catalogue material for each quoted line. Every BOQ line must point to a material so indents and purchases can be checked against it.
            {unmapped > 0 ? <strong className="ml-1 text-amber-700">{unmapped} still need a material.</strong> : null}
          </p>
          <Table<SourceRow>
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={rows}
            scroll={{ y: 420 }}
            columns={[
              {
                title: '',
                key: 'include',
                width: 40,
                render: (_v, row) => (
                  <Checkbox checked={row.include} onChange={(event) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, include: event.target.checked } : item)))} />
                ),
              },
              { title: 'Package', key: 'package', width: 90, render: (_v, row) => WORK_PACKAGE_LABELS[row.package] },
              { title: 'Quoted line', key: 'description', render: (_v, row) => `${row.description} · ${Number(row.quantity)} ${row.uom} × ${formatInr(row.rate)}` },
              {
                title: 'Catalogue material',
                key: 'material',
                width: 380,
                render: (_v, row) => (
                  <MaterialPicker
                    value={row.materialId}
                    placeholder="Choose material"
                    onChange={(id) => setRows((current) => current.map((item) => (item.key === row.key ? { ...item, materialId: id } : item)))}
                  />
                ),
              },
            ]}
          />
        </>
      ) : null}
    </Modal>
  );
}

export function RevisionModal({
  open,
  initial,
  title,
  onClose,
  onSubmit,
}: {
  open: boolean;
  initial?: { reason: string | null; effectiveDate: string | null } | undefined;
  title: string;
  onClose: () => void;
  onSubmit: (input: { reason: string; effectiveDate: string }) => Promise<unknown>;
}) {
  const [form] = Form.useForm<{ reason: string; effectiveDate: string }>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ reason: initial?.reason ?? '', effectiveDate: initial?.effectiveDate ?? todayIso() });
  }, [open, initial, form]);
  return (
    <Modal
      open={open}
      title={title}
      okText="Save"
      confirmLoading={busy}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          setBusy(true);
          try {
            await onSubmit({ reason: values.reason.trim(), effectiveDate: values.effectiveDate });
            onClose();
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to save.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <p className="mb-3 text-sm text-slate-600">A revision starts as a copy of the current approved BOQ. The baseline is never changed.</p>
      <Form form={form} layout="vertical">
        <Form.Item name="reason" label="Reason for revision" rules={[{ required: true, min: 3, message: 'Give the reason for this revision.' }]}>
          <Input.TextArea rows={3} maxLength={2000} placeholder="e.g. Client added acoustic treatment in the banquet hall" />
        </Form.Item>
        <Form.Item name="effectiveDate" label="Effective date" rules={[{ required: true }]}>
          <Input type="date" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
