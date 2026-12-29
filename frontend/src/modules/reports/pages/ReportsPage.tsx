import { RightOutlined } from '@ant-design/icons';
import type { ReportCatalog } from '@sipl/shared';
import { Alert, Input } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchReportCatalog } from '@/modules/reports/services/reports-api';

/** Reports the signed-in person may open, grouped by department (BRD section 11). */
export function ReportsPage() {
  const [catalog, setCatalog] = useState<ReportCatalog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void fetchReportCatalog()
      .then(setCatalog)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load reports.')));
  }, []);
  const term = query.trim().toLowerCase();
  const reports = (catalog?.reports ?? []).filter((report) => `${report.title} ${report.description} ${report.group}`.toLowerCase().includes(term));
  const groups = [...new Set(reports.map((report) => report.group))];
  return (
    <div className="space-y-4">
      <PageTitle
        title="Reports"
        subtitle="Live figures from every module. You see the reports your role gives access to."
        actions={<Input.Search allowClear placeholder="Find a report" aria-label="Find a report" value={query} onChange={(event) => setQuery(event.target.value)} />}
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {catalog && reports.length === 0 ? <Alert type="info" showIcon title="No report matches." /> : null}
      {groups.map((group) => (
        <section key={group}>
          <h2 className="report-group">{group}</h2>
          <div className="report-grid">
            {reports
              .filter((report) => report.group === group)
              .map((report) => (
                <Link key={report.key} to={`/reports/${report.key}`} className="report-card">
                  <span>
                    <strong>{report.title}</strong>
                    <small>{report.description}</small>
                  </span>
                  <RightOutlined />
                </Link>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
