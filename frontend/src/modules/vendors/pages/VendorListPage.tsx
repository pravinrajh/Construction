import { AuditOutlined, CheckCircleFilled, FileExclamationOutlined, PlusOutlined, StopOutlined } from '@ant-design/icons';
import { VENDOR_STATUS_LABELS, VENDOR_STATUSES, type MaterialCategory, type VendorStatus, type VendorSummary, type VendorView } from '@sipl/shared';
import { Button, Input, Select, Table, message } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { VendorStatusPill } from '@/components/common/MasterPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useMasterAccess } from '@/modules/leads/access';
import { fetchCategories, fetchVendorSummary, fetchVendors } from '@/modules/materials/services/master-api';
import { VendorFormModal } from '@/modules/vendors/components/VendorFormModal';

export function VendorListPage() {
  const navigate = useNavigate();
  const access = useMasterAccess();
  const [summary, setSummary] = useState<VendorSummary | null>(null);
  const [categories, setCategories] = useState<MaterialCategory[]>([]);
  const [rows, setRows] = useState<VendorView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<VendorStatus | undefined>(undefined);
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void fetchVendorSummary()
      .then(setSummary)
      .catch(() => undefined);
    void fetchCategories()
      .then(setCategories)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!access.vendorsRead) return;
    let active = true;
    setLoading(true);
    const params: Record<string, string | number> = { page, pageSize: 20 };
    if (query) params.q = query;
    if (status) params.status = status;
    if (categoryId) params.categoryId = categoryId;
    void fetchVendors(params)
      .then((result) => {
        if (active) {
          setRows(result.vendors);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load vendors.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, query, status, categoryId, access.vendorsRead]);

  if (!access.vendorsRead) {
    return (
      <div className="space-y-4">
        <PageTitle title="Vendor master" subtitle="You do not have access to vendors. Ask a company administrator." />
      </div>
    );
  }

  const count = (key: VendorStatus) => summary?.byStatus[key] ?? 0;
  const cards: { key: string; label: string; value: number; caption: string; tone: string; icon: ReactNode; filter?: VendorStatus }[] = [
    { key: 'approved', label: 'Approved', value: count('APPROVED'), caption: 'Selectable for purchase', tone: 'green', icon: <CheckCircleFilled />, filter: 'APPROVED' },
    { key: 'pending', label: 'Awaiting approval', value: count('PENDING_APPROVAL'), caption: `${count('DRAFT')} draft`, tone: 'gold', icon: <AuditOutlined />, filter: 'PENDING_APPROVAL' },
    { key: 'blocked', label: 'Blocked', value: count('BLOCKED'), caption: 'Not selectable', tone: 'red', icon: <StopOutlined />, filter: 'BLOCKED' },
    {
      key: 'docs',
      label: 'Document alerts',
      value: (summary?.documents.expired ?? 0) + (summary?.documents.expiring ?? 0),
      caption: `${summary?.documents.expired ?? 0} expired · ${summary?.documents.expiring ?? 0} within ${summary?.documents.warningDays ?? 30} days`,
      tone: 'blue',
      icon: <FileExclamationOutlined />,
    },
  ];

  return (
    <div className="space-y-4">
      <PageTitle
        title="Vendor master"
        subtitle="Only approved vendors can be selected for RFQs and purchase orders."
        actions={
          access.vendorsManage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
              New vendor
            </Button>
          ) : null
        }
      />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className={`stat-card tone-${card.tone}${card.filter && status === card.filter ? ' is-selected' : ''}`}
            style={card.filter ? undefined : { cursor: 'default' }}
            onClick={() => {
              if (!card.filter) return;
              setStatus(status === card.filter ? undefined : card.filter);
              setPage(1);
            }}
          >
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value">{summary ? card.value : '–'}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="table-card">
        <div className="lead-filters lead-filters-3">
          <Input allowClear placeholder="Search code, name, GSTIN or city" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            placeholder="All statuses"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={VENDOR_STATUSES.map((value) => ({ value, label: VENDOR_STATUS_LABELS[value] }))}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Any category"
            value={categoryId}
            onChange={(value) => {
              setCategoryId(value);
              setPage(1);
            }}
            options={categories.map((item) => ({ value: item.id, label: item.name }))}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<VendorView>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1000 }}
          onRow={(row) => ({ onClick: () => navigate(`/masters/vendors/${row.id}`), style: { cursor: 'pointer' } })}
          pagination={{ current: page, pageSize: 20, total, showTotal: (value) => `${value} vendors`, onChange: setPage }}
          locale={{ emptyText: 'No vendors yet.' }}
          columns={[
            { title: 'Code', dataIndex: 'code', key: 'code', width: 110, render: (value: string) => <strong className="text-[#1a56c4]">{value}</strong> },
            {
              title: 'Vendor',
              key: 'name',
              render: (_value, row) => (
                <span className="client-text">
                  <strong>{row.legalName}</strong>
                  <span>{[row.city, row.state].filter(Boolean).join(', ') || '—'}</span>
                </span>
              ),
            },
            { title: 'GSTIN', key: 'gstin', width: 170, render: (_value, row) => row.gstin ?? (row.pan ? `PAN ${row.pan}` : '—') },
            { title: 'Supplies', key: 'categories', render: (_value, row) => row.categories.map((item) => item.name).join(', ') || '—' },
            {
              title: 'Documents',
              key: 'docs',
              width: 150,
              render: (_value, row) =>
                row.documentAlerts.expired + row.documentAlerts.expiring === 0 ? (
                  <span className="text-slate-400">OK</span>
                ) : (
                  <span className="text-sm font-semibold text-red-600">
                    {row.documentAlerts.expired > 0 ? `${row.documentAlerts.expired} expired` : ''}
                    {row.documentAlerts.expired > 0 && row.documentAlerts.expiring > 0 ? ' · ' : ''}
                    {row.documentAlerts.expiring > 0 ? `${row.documentAlerts.expiring} expiring` : ''}
                  </span>
                ),
            },
            { title: 'Status', key: 'status', width: 170, render: (_value, row) => <VendorStatusPill status={row.status} /> },
          ]}
        />
      </section>
      <VendorFormModal
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(vendorId, note) => {
          setCreating(false);
          if (note) void message.warning(note, 8);
          navigate(`/masters/vendors/${vendorId}`);
        }}
      />
    </div>
  );
}
