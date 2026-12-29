import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { WORK_PACKAGE_LABELS, type IndentLineInput, type IndentOptions, type ProjectListItem } from '@sipl/shared';
import { Alert, Button, Card, Form, Input, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { MaterialPicker } from '@/modules/boq/components/BoqDialogs';
import { formatInr, todayIso } from '@/modules/leads/format';
import { createIndent, fetchIndent, fetchIndentOptions, updateIndent } from '@/modules/indents/services/indent-api';
import { fetchProjects } from '@/modules/projects/services/project-api';

type Row = { key: string; kind: 'BOQ' | 'NON_BOQ'; boqItemId?: string | undefined; materialId?: string | undefined; quantity: string; rate: string; remarks: string };
let seed = 0;
const nextKey = () => `l${(seed += 1)}`;
const QTY = /^\d{1,10}(\.\d{1,3})?$/;

/** Create a draft indent, or edit a draft. Lines come from the current approved BOQ, or a catalogue item marked non-BOQ. */
export function IndentFormPage() {
  const navigate = useNavigate();
  const { indentId } = useParams();
  const [params] = useSearchParams();
  const [form] = Form.useForm<{ projectId: string; requiredBy: string; deliveryLocation: string; purpose: string }>();
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = useState<string | undefined>(params.get('projectId') ?? undefined);
  const [options, setOptions] = useState<IndentOptions | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchProjects({ status: 'ACTIVE', pageSize: 100 })
      .then((result) => setProjects(result.projects))
      .catch(() => undefined);
    if (indentId) {
      void fetchIndent(indentId)
        .then((detail) => {
          setProjectId(detail.project.id);
          form.setFieldsValue({
            projectId: detail.project.id,
            requiredBy: detail.indent.requiredBy,
            deliveryLocation: detail.indent.deliveryLocation,
            purpose: detail.indent.purpose,
          });
          setRows(
            detail.lines.map((line) => ({
              key: nextKey(),
              kind: line.boqItemId ? 'BOQ' : 'NON_BOQ',
              boqItemId: line.boqItemId ?? undefined,
              materialId: line.boqItemId ? undefined : line.material?.id,
              quantity: line.quantity.replace(/\.?0+$/, ''),
              rate: line.rate,
              remarks: line.remarks ?? '',
            })),
          );
        })
        .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this indent.')));
    } else {
      form.setFieldsValue({ ...(projectId ? { projectId } : {}), requiredBy: todayIso() });
    }
  }, [indentId]);

  useEffect(() => {
    if (!projectId) {
      setOptions(null);
      return;
    }
    void fetchIndentOptions(projectId)
      .then(setOptions)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the project BOQ.')));
  }, [projectId]);

  const items = new Map((options?.items ?? []).map((item) => [item.boqItemId, item]));
  const update = (key: string, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const preview = (row: Row) => {
    const rate = row.kind === 'BOQ' ? Number(items.get(row.boqItemId ?? '')?.rate ?? 0) : Number(row.rate || 0);
    return QTY.test(row.quantity) ? Math.round(Number(row.quantity) * rate * 100) / 100 : 0;
  };

  const save = () => {
    void form.validateFields().then(async (values) => {
      const incomplete = rows.find((row) => !QTY.test(row.quantity) || Number(row.quantity) <= 0 || (row.kind === 'BOQ' ? !row.boqItemId : !row.materialId));
      if (rows.length === 0 || incomplete) {
        void message.warning(rows.length === 0 ? 'Add at least one line.' : 'Every line needs an item and a quantity above 0.');
        return;
      }
      setSaving(true);
      const lines: IndentLineInput[] = rows.map((row) => ({
        boqItemId: row.kind === 'BOQ' ? (row.boqItemId ?? null) : null,
        materialId: row.kind === 'NON_BOQ' ? (row.materialId ?? null) : null,
        quantity: row.quantity,
        rate: row.kind === 'NON_BOQ' ? row.rate || '0' : null,
        remarks: row.remarks.trim() || null,
      }));
      try {
        const saved = indentId
          ? await updateIndent(indentId, { requiredBy: values.requiredBy, deliveryLocation: values.deliveryLocation, purpose: values.purpose, lines })
          : await createIndent({ ...values, lines });
        void message.success(`${saved.indent.code} saved as draft. Review the checks, then submit.`);
        navigate(`/indents/${saved.indent.id}`);
      } catch (reason) {
        void message.error(readApiError(reason, 'Unable to save the indent.'));
      } finally {
        setSaving(false);
      }
    });
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={indentId ? 'Edit indent' : 'New indent'}
        subtitle="Request material against the approved BOQ. Quantities over the BOQ, or non-BOQ items, go to higher approval."
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(indentId ? `/indents/${indentId}` : '/indents')}>
              Back
            </Button>
            <Button type="primary" loading={saving} onClick={save}>
              Save draft
            </Button>
          </>
        }
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Card>
        <Form form={form} layout="vertical" requiredMark="optional">
          <div className="grid gap-x-3 md:grid-cols-[2fr_1fr]">
            <Form.Item name="projectId" label="Project" rules={[{ required: true, message: 'Choose the project.' }]}>
              <Select
                disabled={Boolean(indentId)}
                showSearch
                optionFilterProp="label"
                options={projects.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
                onChange={(value: string) => {
                  setProjectId(value);
                  setRows([]);
                }}
              />
            </Form.Item>
            <Form.Item name="requiredBy" label="Required by" rules={[{ required: true }]}>
              <Input type="date" />
            </Form.Item>
          </div>
          <div className="grid gap-x-3 md:grid-cols-2">
            <Form.Item name="deliveryLocation" label="Deliver to" rules={[{ required: true, min: 2, message: 'Enter the delivery location.' }]}>
              <Input maxLength={300} placeholder="e.g. Site store, ground floor" />
            </Form.Item>
            <Form.Item name="purpose" label="Purpose" rules={[{ required: true, min: 3, message: 'Explain what it is for.' }]}>
              <Input maxLength={1000} placeholder="e.g. Banquet hall ceiling, grid A–D" />
            </Form.Item>
          </div>
        </Form>
      </Card>

      {projectId && options && !options.boq ? (
        <Alert type="warning" showIcon title="This project has no approved BOQ yet. Indents are raised against the approved BOQ." />
      ) : null}

      {options?.boq ? (
        <Card
          title={`Lines · against ${options.boq.label}`}
          extra={
            <span className="flex gap-2">
              <Button size="small" icon={<PlusOutlined />} onClick={() => setRows((current) => [...current, { key: nextKey(), kind: 'BOQ', quantity: '', rate: '', remarks: '' }])}>
                BOQ item
              </Button>
              <Button size="small" onClick={() => setRows((current) => [...current, { key: nextKey(), kind: 'NON_BOQ', quantity: '', rate: '', remarks: '' }])}>
                Non-BOQ item
              </Button>
            </span>
          }
        >
          <p className="mb-3 text-sm text-slate-600">
            Rule: excess above {options.rules.threshold}% {options.rules.basis === 'LINE' ? 'of a BOQ line' : 'of the project BOQ value'}, or any non-BOQ item, adds Director
            {options.rules.managementOrder === 'EITHER' ? ' or ' : ' and '}MD approval. Overall increase above {options.rules.major}% is a major exception.
          </p>
          <Table<Row>
            size="small"
            rowKey="key"
            pagination={false}
            dataSource={rows}
            tableLayout="fixed"
            scroll={{ x: 960 }}
            locale={{ emptyText: 'Add a BOQ item or a non-BOQ item.' }}
            columns={[
              {
                title: 'Item',
                key: 'item',
                render: (_v, row) =>
                  row.kind === 'BOQ' ? (
                    <Select
                      showSearch
                      className="w-full"
                      placeholder="Choose BOQ item"
                      optionFilterProp="label"
                      popupMatchSelectWidth={false}
                      {...(row.boqItemId ? { value: row.boqItemId } : {})}
                      onChange={(value: string) => update(row.key, { boqItemId: value })}
                      options={options.items.map((item) => ({
                        value: item.boqItemId,
                        label: `#${item.itemNo} ${WORK_PACKAGE_LABELS[item.package]} · ${item.material?.code ?? ''} ${item.description} — balance ${Number(item.balance)} ${item.uom}`,
                      }))}
                    />
                  ) : (
                    <span className="flex flex-col gap-1">
                      <span className="role-tag w-fit">Non-BOQ</span>
                      <MaterialPicker value={row.materialId} onChange={(value) => update(row.key, { materialId: value })} />
                    </span>
                  ),
              },
              {
                title: 'BOQ / approved / balance',
                key: 'balance',
                width: 160,
                render: (_v, row) => {
                  const item = row.boqItemId ? items.get(row.boqItemId) : undefined;
                  if (!item) return <span className="text-slate-400">—</span>;
                  const after = Number(item.balance) - Number(row.quantity || 0);
                  return (
                    <span className="text-xs">
                      {Number(item.boqQuantity)} / {Number(item.approvedQuantity)} / <strong className={after < 0 ? 'text-red-600' : ''}>{Number(item.balance)}</strong> {item.uom}
                      {Number(item.pendingQuantity) > 0 ? <span className="block text-amber-700">{Number(item.pendingQuantity)} pending on other indents</span> : null}
                    </span>
                  );
                },
              },
              {
                title: 'Quantity',
                key: 'qty',
                width: 125,
                render: (_v, row) => (
                  <Input
                    inputMode="decimal"
                    value={row.quantity}
                    status={row.quantity === '' || QTY.test(row.quantity) ? '' : 'error'}
                    suffix={row.boqItemId ? items.get(row.boqItemId)?.uom : undefined}
                    onChange={(event) => update(row.key, { quantity: event.target.value })}
                  />
                ),
              },
              {
                title: 'Rate',
                key: 'rate',
                width: 110,
                render: (_v, row) =>
                  row.kind === 'BOQ' ? (
                    <span className="text-sm">{row.boqItemId ? formatInr(items.get(row.boqItemId)?.rate ?? '0') : '—'}</span>
                  ) : (
                    <Input inputMode="decimal" placeholder="Estimate" value={row.rate} onChange={(event) => update(row.key, { rate: event.target.value })} />
                  ),
              },
              { title: 'Value', key: 'value', width: 120, align: 'right', render: (_v, row) => <span className="money">{formatInr(String(preview(row)))}</span> },
              {
                title: 'Remarks',
                key: 'remarks',
                width: 150,
                render: (_v, row) => <Input value={row.remarks} maxLength={500} onChange={(event) => update(row.key, { remarks: event.target.value })} />,
              },
              {
                title: '',
                key: 'remove',
                width: 44,
                render: (_v, row) => (
                  <button type="button" className="row-action" aria-label="Remove line" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                    <DeleteOutlined />
                  </button>
                ),
              },
            ]}
          />
          <div className="mt-3 text-right text-sm">
            Estimated value <strong className="money">{formatInr(String(rows.reduce((sum, row) => sum + preview(row), 0)))}</strong>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
