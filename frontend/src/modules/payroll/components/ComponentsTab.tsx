import { PlusOutlined } from '@ant-design/icons';
import { PAY_METHOD_LABELS, type PayComponentInput, type PayComponents, type PayComponentView, type PayMethod } from '@sipl/shared';
import { Alert, Button, Form, Input, InputNumber, Modal, Select, Switch, Table } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInr } from '@/modules/leads/format';
import { MONEY, plain } from '@/modules/payroll/components/PayrollParts';
import { fetchComponents, saveComponent } from '@/modules/payroll/services/payroll-api';

type Values = Omit<PayComponentInput, 'status' | 'maxAmount' | 'baseComponentId'> & { active: boolean; maxAmount?: string; baseComponentId?: string };

/** Earnings and deductions a salary is made of. Nothing statutory is built in: the company enters its own rates. */
export function ComponentsTab() {
  const [list, setList] = useState<PayComponents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<PayComponentView | 'new' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm<Values>();
  const method = Form.useWatch('method', form);
  const kind = Form.useWatch('kind', form);
  useEffect(() => {
    void fetchComponents()
      .then(setList)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load pay components.')));
  }, []);
  if (!list) return error ? <Alert type="error" showIcon title={error} /> : null;
  const names = new Map(list.components.map((item) => [item.id, item.name]));
  const current = editing === 'new' ? null : editing;
  const open = (item: PayComponentView | null) => {
    form.resetFields();
    form.setFieldsValue(
      item
        ? {
            code: item.code, name: item.name, kind: item.kind, method: item.method, proRata: item.proRata, sortOrder: item.sortOrder, active: item.status === 'ACTIVE', defaultValue: plain(item.defaultValue),
            ...(item.maxAmount ? { maxAmount: plain(item.maxAmount) } : {}), ...(item.baseComponentId ? { baseComponentId: item.baseComponentId } : {}),
          }
        : { kind: 'EARNING', method: 'FIXED', defaultValue: '0', proRata: true, sortOrder: (list.components.length + 1) * 10, active: true },
    );
    setSaveError(null);
    setEditing(item ?? 'new');
  };
  const save = async () => {
    const values = await form.validateFields();
    setBusy(true);
    try {
      setList(
        await saveComponent(current?.id ?? null, {
          code: values.code, name: values.name, kind: values.kind, method: values.method, defaultValue: values.defaultValue || '0', sortOrder: values.sortOrder ?? 0, status: values.active ? 'ACTIVE' : 'INACTIVE',
          proRata: values.method === 'FIXED' && Boolean(values.proRata), maxAmount: values.method === 'FIXED' ? null : values.maxAmount || null,
          baseComponentId: values.method === 'PERCENT_OF_COMPONENT' ? (values.baseComponentId ?? null) : null,
        }),
      );
      setEditing(null);
    } catch (reason) {
      setSaveError(readApiError(reason, 'Unable to save this component.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-sm text-slate-500">Add the earnings and deductions your company uses. PF, ESI and tax rates are not built in: enter what your payroll adviser confirms.</p>
        {list.can.manage ? (
          <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
            Add component
          </Button>
        ) : null}
      </div>
      <Table<PayComponentView>
        size="small"
        rowKey="id"
        dataSource={list.components}
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: 'No components yet. Start with Basic.' }}
        columns={[
          { title: 'Code', dataIndex: 'code' },
          { title: 'Name', dataIndex: 'name' },
          { title: 'Type', key: 'kind', render: (_v, row) => (row.kind === 'EARNING' ? 'Earning' : 'Deduction') },
          {
            title: 'Worked out as',
            key: 'method',
            render: (_v, row) =>
              row.method === 'FIXED'
                ? `Fixed amount${row.proRata ? ', reduced for unpaid days' : ''}`
                : `${plain(row.defaultValue)}% of ${row.method === 'PERCENT_OF_GROSS' ? 'gross pay' : (names.get(row.baseComponentId ?? '') ?? 'another earning')}${row.maxAmount ? `, up to ${formatInr(row.maxAmount)}` : ''}`,
          },
          { title: 'Status', key: 'status', render: (_v, row) => (row.status === 'ACTIVE' ? 'In use' : 'Not in use') },
          { title: '', key: 'edit', render: (_v, row) => (list.can.manage ? <Button size="small" onClick={() => open(row)}>Edit</Button> : null) },
        ]}
      />
      <Modal open={editing !== null} forceRender title={current ? `Edit ${current.name}` : 'Add pay component'} okText="Save" confirmLoading={busy} onCancel={() => setEditing(null)} onOk={() => void save().catch(() => undefined)}>
        <Form form={form} layout="vertical">
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Form.Item name="name" label="Name" rules={[{ required: true, min: 2, message: 'Enter a name.' }]}>
              <Input maxLength={100} placeholder="Basic" />
            </Form.Item>
            <Form.Item name="code" label="Code" rules={[{ required: true, pattern: /^[A-Za-z0-9_]{1,20}$/, message: 'Letters, digits or underscore.' }]}>
              <Input maxLength={20} placeholder="BASIC" />
            </Form.Item>
            <Form.Item name="kind" label="Type">
              <Select options={[{ value: 'EARNING', label: 'Earning' }, { value: 'DEDUCTION', label: 'Deduction' }]} />
            </Form.Item>
            <Form.Item name="method" label="Worked out as">
              <Select options={(Object.keys(PAY_METHOD_LABELS) as PayMethod[]).filter((value) => value !== 'PERCENT_OF_GROSS' || kind === 'DEDUCTION').map((value) => ({ value, label: PAY_METHOD_LABELS[value] }))} />
            </Form.Item>
          </div>
          {method === 'PERCENT_OF_COMPONENT' ? (
            <Form.Item name="baseComponentId" label="Percentage of" rules={[{ required: true, message: 'Choose an earning.' }]}>
              <Select options={list.components.filter((item) => item.kind === 'EARNING' && item.method === 'FIXED' && item.id !== current?.id).map((item) => ({ value: item.id, label: item.name }))} />
            </Form.Item>
          ) : null}
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Form.Item name="defaultValue" label={method === 'FIXED' ? 'Usual amount (₹)' : 'Usual percentage'} extra="Can be changed for each employee." rules={[{ pattern: MONEY, message: 'Enter a number.' }]}>
              <Input inputMode="decimal" />
            </Form.Item>
            {method === 'FIXED' ? (
              <Form.Item name="proRata" label="Reduce for unpaid days" valuePropName="checked">
                <Switch />
              </Form.Item>
            ) : (
              <Form.Item name="maxAmount" label="Not more than (₹)" rules={[{ pattern: MONEY, message: 'Enter an amount.' }]}>
                <Input inputMode="decimal" placeholder="No limit" />
              </Form.Item>
            )}
            <Form.Item name="sortOrder" label="Position on the payslip">
              <InputNumber min={0} max={999} precision={0} />
            </Form.Item>
            <Form.Item name="active" label="In use" valuePropName="checked">
              <Switch />
            </Form.Item>
          </div>
          {saveError ? <Alert type="error" showIcon title={saveError} /> : null}
        </Form>
      </Modal>
    </div>
  );
}
