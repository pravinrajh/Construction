import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import type { PayKind, PayslipDetail } from '@sipl/shared';
import { Alert, Button } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, formatInr } from '@/modules/leads/format';
import { monthName } from '@/modules/payroll/components/PayrollParts';
import { fetchPayslip } from '@/modules/payroll/services/payroll-api';

/** One payslip, laid out to print or save as PDF. */
export function PayslipPage() {
  const { slipId = '' } = useParams();
  const navigate = useNavigate();
  const [slip, setSlip] = useState<PayslipDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setSlip(null);
    void fetchPayslip(slipId)
      .then(setSlip)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this payslip.')));
  }, [slipId]);
  if (!slip) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { days, employee } = slip;
  const side = (kind: PayKind, title: string, totalLabel: string, total: string) => (
    <table>
      <thead>
        <tr>
          <th scope="col">{title}</th>
          <th scope="col">Amount</th>
        </tr>
      </thead>
      <tbody>
        {[...slip.lines.filter((line) => line.kind === kind).map((line) => ({ name: line.name, amount: line.amount })), ...slip.adjustments.filter((line) => line.kind === kind).map((line) => ({ name: line.label, amount: line.amount }))].map((line, index) => (
          <tr key={`${line.name}-${index}`}>
            <td>{line.name}</td>
            <td>{formatInr(line.amount)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td>{totalLabel}</td>
          <td>{formatInr(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
  const facts: [string, string][] = [
    ['Employee', `${employee.name} (${employee.code})`],
    ['Designation', employee.designation ?? '—'],
    ['Department', employee.department ?? '—'],
    ['Joined', formatDisplayDate(employee.joiningDate)],
    ['Paid days', `${days.paidDays} of ${days.totalDays}`],
    ['Unpaid days', String(days.unpaidDays)],
  ];
  return (
    <div className="space-y-4">
      <div className="no-print">
        <PageTitle
          title={`Payslip for ${monthName(slip.month)}`}
          subtitle={employee.name}
          actions={
            <>
              <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(-1)}>
                Back
              </Button>
              <Button type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            </>
          }
        />
      </div>
      {slip.status !== 'APPROVED' ? <Alert type="warning" showIcon title="Not approved yet. The amounts can still change." /> : null}
      <article className="payslip">
        <header>
          <strong>{slip.company}</strong>
          <span>Payslip for {monthName(slip.month)}</span>
        </header>
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="payslip-sides">
          {side('EARNING', 'Earnings', 'Gross pay', slip.gross)}
          {side('DEDUCTION', 'Deductions', 'Total deductions', slip.deductions)}
        </div>
        <footer>
          <span>Net pay</span>
          <strong>{formatInr(slip.net)}</strong>
        </footer>
      </article>
    </div>
  );
}
