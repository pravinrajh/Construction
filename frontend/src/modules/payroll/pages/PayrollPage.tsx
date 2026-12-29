import { CalculatorOutlined } from '@ant-design/icons';
import type { PayrollRunBrief, PayrollRuns } from '@sipl/shared';
import { Alert, Button, Input, Modal, Table, Tabs } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { shiftMonth } from '@/modules/hr/components/HrWidgets';
import { formatInr, todayIso } from '@/modules/leads/format';
import { ComponentsTab } from '@/modules/payroll/components/ComponentsTab';
import { PayrollPill, monthName } from '@/modules/payroll/components/PayrollParts';
import { SalariesTab } from '@/modules/payroll/components/SalariesTab';
import { createRun, fetchRuns } from '@/modules/payroll/services/payroll-api';

/** Monthly payroll from reviewed attendance (BRD 5.5). */
export function PayrollPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'runs';
  const [runs, setRuns] = useState<PayrollRuns | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  useEffect(() => {
    if (tab !== 'runs') return;
    void fetchRuns()
      .then(setRuns)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load payroll.')));
  }, [tab]);
  const start = async () => {
    setBusy(true);
    setCreateError(null);
    try {
      const created = await createRun(month!);
      navigate(`/payroll/runs/${created.run.id}`);
    } catch (reason) {
      setCreateError(readApiError(reason, 'Unable to start payroll.'));
    } finally {
      setBusy(false);
    }
  };
  const setup = runs?.setup;
  return (
    <div className="space-y-4">
      <PageTitle
        title="Payroll"
        subtitle="Pay is worked out from attendance and leave that HR has reviewed, then approved by someone else."
        actions={
          runs?.can.manage ? (
            <Button
              type="primary"
              icon={<CalculatorOutlined />}
              disabled={setup!.components === 0}
              onClick={() => {
                setCreateError(null);
                setMonth(shiftMonth(todayIso().slice(0, 7), -1));
              }}
            >
              Run payroll
            </Button>
          ) : null
        }
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {setup && (setup.components === 0 || setup.withoutSalary > 0) ? (
        <Alert
          type="info"
          showIcon
          title={setup.components === 0 ? 'Set up pay components to begin' : `${setup.withoutSalary} of ${setup.employees} employees have no salary set`}
          description={setup.components === 0 ? <Link to="/payroll?tab=components">Add the earnings and deductions you use</Link> : <Link to="/payroll?tab=salaries">Set salaries</Link>}
        />
      ) : null}
      <section className="table-card">
        <Tabs
          className="px-4"
          activeKey={tab}
          destroyOnHidden
          onChange={(key) => setParams({ tab: key })}
          items={[
            {
              key: 'runs',
              label: 'Monthly payroll',
              children: (
                <Table<PayrollRunBrief>
                  className="pb-4"
                  size="middle"
                  rowKey="id"
                  loading={!runs && !error}
                  dataSource={runs?.runs ?? []}
                  pagination={{ pageSize: 12, hideOnSinglePage: true }}
                  scroll={{ x: 'max-content' }}
                  locale={{ emptyText: 'No payroll has been run yet.' }}
                  columns={[
                    { title: 'Month', key: 'month', render: (_v, row) => <Link to={`/payroll/runs/${row.id}`}>{monthName(row.month)}</Link> },
                    { title: 'Status', key: 'status', render: (_v, row) => <PayrollPill status={row.status} /> },
                    { title: 'Employees', dataIndex: 'employeeCount', align: 'right' },
                    { title: 'Gross', key: 'gross', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.gross)}</span> },
                    { title: 'Deductions', key: 'deductions', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.deductions)}</span> },
                    { title: 'Net pay', key: 'net', align: 'right', render: (_v, row) => <strong className="money">{formatInr(row.net)}</strong> },
                  ]}
                />
              ),
            },
            { key: 'salaries', label: 'Salaries', children: <SalariesTab /> },
            { key: 'components', label: 'Pay components', children: <ComponentsTab /> },
          ]}
        />
      </section>
      <Modal open={month !== null} title="Run payroll" okText="Work out pay" confirmLoading={busy} okButtonProps={{ disabled: !month }} onCancel={() => setMonth(null)} onOk={() => void start()}>
        <label>
          <span className="mb-1 block">Month</span>
          <Input type="month" value={month ?? ''} max={todayIso().slice(0, 7)} onChange={(event) => setMonth(event.target.value)} />
        </label>
        <p className="mt-2 text-sm text-slate-500">This makes a draft. You can check it, add one-off amounts and work it out again before sending it for approval.</p>
        {createError ? <Alert type="error" showIcon title={createError} /> : null}
      </Modal>
    </div>
  );
}
