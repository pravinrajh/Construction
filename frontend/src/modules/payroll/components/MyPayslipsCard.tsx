import type { MyPayslips } from '@sipl/shared';
import { Card } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatInr } from '@/modules/leads/format';
import { monthName } from '@/modules/payroll/components/PayrollParts';
import { fetchMyPayslips } from '@/modules/payroll/services/payroll-api';

/** The signed-in employee's own approved payslips. */
export function MyPayslipsCard() {
  const [mine, setMine] = useState<MyPayslips | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    void fetchMyPayslips()
      .then(setMine)
      .catch(() => setFailed(true));
  }, []);
  return (
    <Card title="My payslips">
      {failed ? <span className="lead-empty">Payslips could not be loaded.</span> : null}
      {mine && mine.payslips.length === 0 ? <span className="lead-empty">Your payslips appear here once payroll is approved.</span> : null}
      <ul className="ws-list">
        {mine?.payslips.map((slip) => (
          <li key={slip.id}>
            <span className="ws-list-text">
              <strong>
                <Link to={`/payslips/${slip.id}`}>{monthName(slip.month)}</Link>
              </strong>
              <span>
                {Number(slip.paidDays)} of {Number(slip.totalDays)} days paid
              </span>
            </span>
            <span className="ws-list-side">
              <strong className="money">{formatInr(slip.net)}</strong>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
