import type { PayComponentView, Salaries, SalaryRow } from '@sipl/shared';
import { Alert, Button, Checkbox, Input, Modal, Table } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInr, todayIso } from '@/modules/leads/format';
import { MONEY, monthName, plain } from '@/modules/payroll/components/PayrollParts';
import { fetchComponents, fetchSalaries, saveSalary } from '@/modules/payroll/services/payroll-api';

type Draft = Record<string, { on: boolean; value: string }>;

/** What each employee is paid, from which month. */
export function SalariesTab() {
  const [salaries, setSalaries] = useState<Salaries | null>(null);
  const [components, setComponents] = useState<PayComponentView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<SalaryRow | null>(null);
  const [month, setMonth] = useState('');
  const [draft, setDraft] = useState<Draft>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void Promise.all([fetchSalaries(), fetchComponents()])
      .then(([next, list]) => {
        setSalaries(next);
        setComponents(list.components);
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load salaries.')));
  }, []);
  if (!salaries) return error ? <Alert type="error" showIcon title={error} /> : null;
  const open = (row: SalaryRow) => {
    const values = new Map(row.salary?.lines.map((line) => [line.componentId, line.value]));
    setDraft(Object.fromEntries(components.map((item) => [item.id, { on: values.has(item.id) || (!row.salary && item.status === 'ACTIVE'), value: plain(values.get(item.id) ?? item.defaultValue) }])));
    setMonth(row.salary ? todayIso().slice(0, 7) : row.joiningDate.slice(0, 7) > todayIso().slice(0, 7) ? row.joiningDate.slice(0, 7) : todayIso().slice(0, 7));
    setSaveError(null);
    setEditing(row);
  };
  const shown = components.filter((item) => item.status === 'ACTIVE' || draft[item.id]?.on);
  const save = async () => {
    const lines = shown.filter((item) => draft[item.id]?.on).map((item) => ({ componentId: item.id, name: item.name, value: draft[item.id]!.value.trim() }));
    const bad = lines.find((line) => !MONEY.test(line.value));
    if (bad || lines.length === 0) {
      setSaveError(bad ? `${bad.name}: enter a number.` : 'Choose at least one component.');
      return;
    }
    setBusy(true);
    try {
      setSalaries(await saveSalary(editing!.employee.id, { month, lines: lines.map(({ componentId, value }) => ({ componentId, value })) }));
      setEditing(null);
    } catch (reason) {
      setSaveError(readApiError(reason, 'Unable to save this salary.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3 pb-4">
      {components.length === 0 ? <Alert type="info" showIcon title="Add pay components first, for example Basic." /> : null}
      <Table<SalaryRow>
        size="small"
        rowKey={(row) => row.employee.id}
        dataSource={salaries.employees}
        pagination={{ pageSize: 25, hideOnSinglePage: true }}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: 'Employee', key: 'employee', render: (_v, row) => <span className="client-text"><strong>{row.employee.name}</strong><span>{[row.employee.code, row.designation].filter(Boolean).join(' · ')}</span></span> },
          { title: 'From', key: 'from', render: (_v, row) => (row.salary ? monthName(row.salary.fromMonth) : <span className="text-red-600">No salary set</span>) },
          { title: 'Gross', key: 'gross', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.salary?.gross ?? null)}</span> },
          { title: 'Deductions', key: 'deductions', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.salary?.deductions ?? null)}</span> },
          { title: 'Net for a full month', key: 'net', align: 'right', render: (_v, row) => <strong className="money">{formatInr(row.salary?.net ?? null)}</strong> },
          { title: '', key: 'edit', render: (_v, row) => (salaries.can.manage ? <Button size="small" disabled={components.length === 0} onClick={() => open(row)}>{row.salary ? 'Change' : 'Set salary'}</Button> : null) },
        ]}
      />
      <Modal open={editing !== null} title={editing ? `Salary of ${editing.employee.name}` : ''} okText="Save" confirmLoading={busy} onCancel={() => setEditing(null)} onOk={() => void save()}>
        <label className="mb-3 block">
          <span className="mb-1 block">From month</span>
          <Input type="month" value={month} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <ul className="ws-list">
          {shown.map((item) => (
            <li key={item.id}>
              <Checkbox checked={draft[item.id]?.on ?? false} onChange={(event) => setDraft((now) => ({ ...now, [item.id]: { ...now[item.id]!, on: event.target.checked } }))}>
                {item.name} {item.kind === 'DEDUCTION' ? <small className="text-slate-500">(deduction)</small> : null}
              </Checkbox>
              <Input
                className="!ml-auto !w-36"
                inputMode="decimal"
                aria-label={`${item.name} ${item.method === 'FIXED' ? 'amount' : 'percentage'}`}
                {...(item.method === 'FIXED' ? { prefix: '₹' } : { suffix: '%' })}
                disabled={!draft[item.id]?.on}
                value={draft[item.id]?.value ?? ''}
                onChange={(event) => setDraft((now) => ({ ...now, [item.id]: { ...now[item.id]!, value: event.target.value } }))}
              />
            </li>
          ))}
        </ul>
        {editing && editing.history.length > 0 ? <p className="mt-3 text-xs text-slate-500">Gross so far: {editing.history.map((item) => `${monthName(item.fromMonth)} ${formatInr(item.gross)}`).join(' · ')}</p> : null}
        {saveError ? <Alert className="!mt-3" type="error" showIcon title={saveError} /> : null}
      </Modal>
    </div>
  );
}
