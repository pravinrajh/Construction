import type { AuditEntryView, AuditPage, LeadPerson } from '@sipl/shared';
import { Alert, DatePicker, Select, Table } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime } from '@/modules/leads/format';
import { fetchAudit, fetchMembers } from '@/modules/settings/services/settings-api';

const words = (value: string) => {
  const text = value.replace(/[._]+/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const detail = (metadata: Record<string, unknown> | null) =>
  Object.entries(metadata ?? {})
    .filter(([, value]) => value !== null && value !== '')
    .map(([key, value]) => `${words(key)}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`)
    .join(' · ');

const PAGE_SIZE = 25;
const ENTITY_TYPES = [
  'lead', 'opportunity', 'tender', 'project', 'indent', 'rfq', 'purchase_order', 'grn', 'invoice', 'payment', 'vendor', 'material', 'employee',
  'attendance_punch', 'attendance_regularisation', 'leave_request', 'site_assignment', 'work_site', 'settings', 'role', 'member', 'invitation', 'tenant',
];

export function AuditTab() {
  const [people, setPeople] = useState<LeadPerson[]>([]);
  const [result, setResult] = useState<AuditPage | null>(null);
  const [filters, setFilters] = useState<{ entityType?: string; actorUserId?: string; from?: string; to?: string; page: number }>({ page: 1 });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    // Without access to members the log still works, only the user filter is empty.
    void fetchMembers().then((view) => setPeople(view.members.map((member) => member.user))).catch(() => undefined);
  }, []);
  useEffect(() => {
    let live = true;
    setLoading(true);
    const params = Object.fromEntries(Object.entries({ ...filters, pageSize: PAGE_SIZE }).filter(([, value]) => value !== undefined)) as Record<string, string | number>;
    void fetchAudit(params)
      .then((page) => {
        if (live) {
          setResult(page);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (live) setError(readApiError(reason, 'Unable to load the audit log.'));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [filters]);
  const change = (next: { entityType?: string | undefined; actorUserId?: string | undefined; from?: string | undefined; to?: string | undefined }) =>
    setFilters((current) => {
      const merged = { ...current, ...next, page: 1 };
      return Object.fromEntries(Object.entries(merged).filter(([, value]) => value)) as typeof current;
    });
  return (
    <div className="space-y-4">
      <div className="report-filters">
        <Select allowClear showSearch optionFilterProp="label" placeholder="All records" aria-label="Record type" style={{ width: 200 }} onChange={(value?: string) => change({ entityType: value })} options={ENTITY_TYPES.map((value) => ({ value, label: value === 'tenant' ? 'Company' : value === 'grn' ? 'GRN' : value === 'rfq' ? 'RFQ' : words(value) }))} />
        <Select allowClear showSearch optionFilterProp="label" placeholder="All users" aria-label="User" style={{ width: 220 }} onChange={(value?: string) => change({ actorUserId: value })} options={people.map((person) => ({ value: person.id, label: person.name }))} />
        <DatePicker.RangePicker allowEmpty={[true, true]} format="DD MMM YYYY" onChange={(range) => change({ from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD') })} />
      </div>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Table<AuditEntryView>
        size="middle"
        rowKey="id"
        loading={loading}
        dataSource={result?.entries ?? []}
        locale={{ emptyText: 'No activity for these filters.' }}
        scroll={{ x: 800 }}
        pagination={{ current: filters.page, pageSize: PAGE_SIZE, total: result?.total ?? 0, showSizeChanger: false, showTotal: (total) => `${total} entries`, onChange: (page) => setFilters((current) => ({ ...current, page })) }}
        columns={[
          { title: 'When', key: 'when', width: 190, render: (_v, row) => formatDateTime(row.createdAt) },
          { title: 'User', key: 'user', width: 180, render: (_v, row) => row.actor?.name ?? 'System' },
          { title: 'Action', key: 'action', width: 220, render: (_v, row) => words(row.action) },
          { title: 'Details', key: 'details', render: (_v, row) => <span className="break-words text-sm text-slate-600">{detail(row.metadata) || '—'}</span> },
        ]}
      />
    </div>
  );
}
