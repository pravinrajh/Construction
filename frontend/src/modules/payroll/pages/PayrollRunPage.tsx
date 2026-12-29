import { ArrowLeftOutlined, CheckOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined, RollbackOutlined, SendOutlined } from '@ant-design/icons';
import type { PayKind, PayrollRunDetail, PayslipView } from '@sipl/shared';
import { Alert, Button, Input, Modal, Select, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatInr } from '@/modules/leads/format';
import { MONEY, PayrollPill, monthName, plain } from '@/modules/payroll/components/PayrollParts';
import { decideRun, discardRun, fetchRun, recalculateRun, saveAdjustments, submitRun } from '@/modules/payroll/services/payroll-api';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';

type Line = { kind: PayKind; label: string; amount: string };

function AdjustmentsModal({ slip, onClose, onSaved }: { slip: PayslipView; onClose: () => void; onSaved: (next: PayrollRunDetail) => void }) {
  const [lines, setLines] = useState<Line[]>(slip.adjustments.length > 0 ? slip.adjustments.map((line) => ({ ...line, amount: plain(line.amount) })) : [{ kind: 'EARNING', label: '', amount: '' }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = (index: number, values: Partial<Line>) => setLines((now) => now.map((line, at) => (at === index ? { ...line, ...values } : line)));
  const save = async () => {
    const filled = lines.filter((line) => line.label.trim() || line.amount.trim());
    if (filled.some((line) => line.label.trim().length < 2 || !MONEY.test(line.amount) || Number(line.amount) === 0)) {
      setError('Give each line a description and an amount.');
      return;
    }
    setBusy(true);
    try {
      onSaved(await saveAdjustments(slip.id, filled));
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save.'));
      setBusy(false);
    }
  };
  return (
    <Modal open title={`One-off amounts for ${slip.employee.name}`} okText="Save" confirmLoading={busy} width={600} onCancel={onClose} onOk={() => void save()}>
      <div className="space-y-2">
        {lines.map((line, index) => (
          <div key={index} className="charge-row">
            <Select aria-label="Type" value={line.kind} onChange={(kind) => change(index, { kind })} options={[{ value: 'EARNING', label: 'Add' }, { value: 'DEDUCTION', label: 'Deduct' }]} />
            <Input aria-label="Description" placeholder="Incentive, advance recovered…" maxLength={100} value={line.label} onChange={(event) => change(index, { label: event.target.value })} />
            <Input aria-label="Amount" inputMode="decimal" prefix="₹" value={line.amount} onChange={(event) => change(index, { amount: event.target.value })} />
            <Button icon={<DeleteOutlined />} aria-label="Remove line" onClick={() => setLines((now) => now.filter((_line, at) => at !== index))} />
          </div>
        ))}
        <Button icon={<PlusOutlined />} onClick={() => setLines((now) => [...now, { kind: 'EARNING', label: '', amount: '' }])}>
          Add line
        </Button>
        {error ? <Alert type="error" showIcon title={error} /> : null}
      </div>
    </Modal>
  );
}

export function PayrollRunPage() {
  const { runId = '' } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<PayrollRunDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState<'APPROVE' | 'SEND_BACK' | null>(null);
  const [editing, setEditing] = useState<PayslipView | null>(null);
  useEffect(() => {
    setDetail(null);
    void fetchRun(runId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this payroll.')));
  }, [runId]);
  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { run, can } = detail;
  const act = async (work: Promise<PayrollRunDetail>, done: string) => {
    setBusy(true);
    try {
      setDetail(await work);
      void message.success(done);
    } catch (reason) {
      void message.error(readApiError(reason, 'Unable to update payroll.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            Payroll for {monthName(run.month)}
            <PayrollPill status={run.status} />
          </span>
        }
        subtitle={`Worked out ${formatDateTime(run.calculatedAt)}${run.decidedBy && run.status === 'APPROVED' ? ` · approved by ${run.decidedBy.name}` : ''}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/payroll')}>
              Payroll
            </Button>
            {can.edit ? (
              <>
                <Button
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() =>
                    Modal.confirm({
                      title: `Delete the ${monthName(run.month)} draft?`,
                      content: 'One-off amounts entered here are lost. You can run the month again.',
                      okText: 'Delete draft',
                      okButtonProps: { danger: true },
                      onOk: () => discardRun(run.id).then(() => navigate('/payroll')).catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to delete.'))),
                    })
                  }
                >
                  Delete draft
                </Button>
                <Button icon={<ReloadOutlined />} loading={busy} onClick={() => void act(recalculateRun(run.id), 'Worked out again from current attendance and salaries.')}>
                  Work out again
                </Button>
                <Button type="primary" icon={<SendOutlined />} disabled={!can.submit} loading={busy} onClick={() => void act(submitRun(run.id), 'Sent for approval.')}>
                  Send for approval
                </Button>
              </>
            ) : null}
            {can.decide ? (
              <>
                <Button icon={<RollbackOutlined />} onClick={() => setPrompt('SEND_BACK')}>
                  Send back
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt('APPROVE')}>
                  Approve
                </Button>
              </>
            ) : null}
          </>
        }
      />
      {detail.problems.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          title="Before this can be sent for approval"
          description={
            <ul className="m-0 pl-4">
              {detail.problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          }
          action={detail.review.leave + detail.review.punches + detail.review.regularisations > 0 ? <Link to={detail.review.leave > 0 ? '/hr?tab=leave' : '/hr?tab=exceptions'}>Open HR</Link> : null}
        />
      ) : null}
      {run.status === 'DRAFT' && run.remarks ? <Alert type="warning" showIcon title="Sent back" description={run.remarks} /> : null}
      {detail.submittedByYou ? <Alert type="info" showIcon title="Waiting for approval" description="You sent this payroll, so someone else has to approve it." /> : null}
      {detail.withoutSalary.length > 0 ? (
        <Alert type="info" showIcon title={`Not included, no salary set: ${detail.withoutSalary.map((item) => item.name).join(', ')}`} action={<Link to="/payroll?tab=salaries">Set salaries</Link>} />
      ) : null}
      <div className="stat-grid stat-grid-4">
        {(
          [
            ['Employees', String(run.employeeCount), 'blue'],
            ['Gross', formatInr(run.gross), 'gold'],
            ['Deductions', formatInr(run.deductions), 'navy'],
            ['Net pay', formatInr(run.net), 'green'],
          ] as const
        ).map(([label, value, tone]) => (
          <div key={label} className={`stat-card report-kpi tone-${tone}`}>
            <span className="stat-body">
              <span className="stat-label">{label}</span>
              <span className="stat-value stat-value-sm">{value}</span>
            </span>
          </div>
        ))}
      </div>
      <section className="table-card">
        <Table<PayslipView>
          size="middle"
          rowKey="id"
          dataSource={detail.payslips}
          pagination={{ pageSize: 25, hideOnSinglePage: true }}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Employee', key: 'employee', render: (_v, row) => <span className="client-text"><Link to={`/payslips/${row.id}`}>{row.employee.name}</Link><span>{row.employee.code}</span></span> },
            { title: 'Paid days', key: 'days', align: 'right', render: (_v, row) => `${row.days.paidDays} of ${row.days.totalDays}` },
            { title: 'Absent', key: 'absent', align: 'right', render: (_v, row) => row.days.absent },
            { title: 'Leave', key: 'leave', align: 'right', render: (_v, row) => row.days.paidLeave + row.days.unpaidLeave },
            { title: 'No punch-out', key: 'missed', align: 'right', render: (_v, row) => row.days.missedOut },
            { title: 'Gross', key: 'gross', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.gross)}</span> },
            { title: 'Deductions', key: 'deductions', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.deductions)}</span> },
            { title: 'Net pay', key: 'net', align: 'right', render: (_v, row) => <strong className={`money${row.net.startsWith('-') ? ' text-red-600' : ''}`}>{formatInr(row.net)}</strong> },
            {
              title: '',
              key: 'edit',
              render: (_v, row) =>
                can.edit ? (
                  <Button size="small" onClick={() => setEditing(row)}>
                    One-off amounts{row.adjustments.length > 0 ? ` (${row.adjustments.length})` : ''}
                  </Button>
                ) : null,
            },
          ]}
        />
      </section>
      {editing ? (
        <AdjustmentsModal
          key={editing.id}
          slip={editing}
          onClose={() => setEditing(null)}
          onSaved={(next) => {
            setDetail(next);
            setEditing(null);
          }}
        />
      ) : null}
      <RemarksModal
        open={prompt !== null}
        title={prompt === 'APPROVE' ? `Approve payroll for ${monthName(run.month)}: ${formatInr(run.net)}` : 'Send payroll back'}
        okText={prompt === 'APPROVE' ? 'Approve' : 'Send back'}
        required={prompt !== 'APPROVE'}
        label={prompt === 'APPROVE' ? 'Remarks' : 'Reason'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => decideRun(run.id, { decision: prompt!, remarks }).then(setDetail)}
      />
    </div>
  );
}
