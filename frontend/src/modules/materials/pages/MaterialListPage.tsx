import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import type { MaterialCategory, MaterialView } from '@sipl/shared';
import { Button, Input, Select, Table } from 'antd';
import { useEffect, useState } from 'react';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useMasterAccess } from '@/modules/leads/access';
import { MaterialFormModal } from '@/modules/materials/components/MaterialFormModal';
import { fetchCategories, fetchMaterials } from '@/modules/materials/services/master-api';

export function MaterialListPage() {
  const access = useMasterAccess();
  const [categories, setCategories] = useState<MaterialCategory[]>([]);
  const [rows, setRows] = useState<MaterialView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE' | undefined>('ACTIVE');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ material?: MaterialView } | null>(null);
  const [reload, setReload] = useState(0);

  const loadCategories = () =>
    void fetchCategories()
      .then(setCategories)
      .catch(() => undefined);

  useEffect(loadCategories, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params: Record<string, string | number> = { page, pageSize };
    if (query) params.q = query;
    if (categoryId) params.categoryId = categoryId;
    if (status) params.status = status;
    void fetchMaterials(params)
      .then((result) => {
        if (active) {
          setRows(result.materials);
          setTotal(result.total);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(readApiError(reason, 'Unable to load materials.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, pageSize, query, categoryId, status, reload]);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Material master"
        subtitle="One catalogue for procurement and sites. Pick items from here instead of typing free text."
        actions={
          access.materialsManage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>
              New material
            </Button>
          ) : null
        }
      />
      <section className="table-card">
        <div className="lead-filters lead-filters-3">
          <Input allowClear placeholder="Search code, description, specification, alias or HSN" value={search} onChange={(event) => setSearch(event.target.value)} />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="All categories"
            value={categoryId}
            onChange={(value) => {
              setCategoryId(value);
              setPage(1);
            }}
            options={categories.map((item) => ({ value: item.id, label: item.name }))}
          />
          <Select
            allowClear
            placeholder="Any status"
            value={status}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
            ]}
          />
        </div>
        {error ? <p className="px-4 pt-3 text-sm text-red-600">{error}</p> : null}
        <Table<MaterialView>
          className="lead-table"
          rowKey="id"
          loading={loading}
          dataSource={rows}
          scroll={{ x: 1000 }}
          pagination={{
            current: page,
            pageSize,
            total,
            showSizeChanger: true,
            showTotal: (value) => `${value} materials`,
            onChange: (nextPage, nextSize) => {
              setPage(nextSize !== pageSize ? 1 : nextPage);
              setPageSize(nextSize);
            },
          }}
          locale={{ emptyText: access.materialsManage ? 'No materials yet. Add the first one.' : 'No materials found.' }}
          columns={[
            { title: 'Code', dataIndex: 'code', key: 'code', width: 120, render: (value: string) => <strong className="text-[#1a56c4]">{value}</strong> },
            {
              title: 'Material',
              key: 'description',
              render: (_value, row) => (
                <span className="client-text">
                  <strong>{row.description}</strong>
                  <span>{row.specification ?? '—'}</span>
                  {row.aliases.length > 0 ? <span className="text-xs">Also: {row.aliases.join(', ')}</span> : null}
                </span>
              ),
            },
            { title: 'Category', dataIndex: 'categoryName', key: 'category', width: 170 },
            { title: 'Unit', dataIndex: 'uom', key: 'uom', width: 80 },
            { title: 'HSN', key: 'hsn', width: 100, render: (_value, row) => row.hsnCode ?? '—' },
            { title: 'GST', key: 'gst', width: 80, render: (_value, row) => (row.gstRate ? `${Number(row.gstRate)}%` : '—') },
            {
              title: 'Status',
              key: 'status',
              width: 100,
              render: (_value, row) => (
                <span className={row.status === 'ACTIVE' ? 'font-semibold text-green-700' : 'text-slate-400'}>{row.status === 'ACTIVE' ? 'Active' : 'Inactive'}</span>
              ),
            },
            ...(access.materialsManage
              ? [
                  {
                    title: '',
                    key: 'edit',
                    width: 60,
                    render: (_value: unknown, row: MaterialView) => (
                      <button type="button" className="row-action" aria-label={`Edit ${row.code}`} onClick={() => setEditing({ material: row })}>
                        <EditOutlined />
                      </button>
                    ),
                  },
                ]
              : []),
          ]}
        />
      </section>
      <MaterialFormModal
        open={editing !== null}
        material={editing?.material}
        categories={categories}
        onCategoriesChanged={loadCategories}
        onClose={() => setEditing(null)}
        onSaved={() => setReload((value) => value + 1)}
      />
    </div>
  );
}
