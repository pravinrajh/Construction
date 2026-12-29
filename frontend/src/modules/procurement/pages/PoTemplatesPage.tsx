import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import type { PoTemplate, PoTemplateList } from '@sipl/shared';
import { Alert, Button, Modal, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInrWhole } from '@/modules/leads/format';
import { TemplateDialog, templateStart, type TemplateStart } from '@/modules/procurement/components/TemplateDialog';
import { deletePoTemplate, fetchPoTemplates } from '@/modules/procurement/services/procurement-api';

/** Saved terms, GST and charges for purchase orders raised again and again. */
export function PoTemplatesPage() {
  const navigate = useNavigate();
  const [list, setList] = useState<PoTemplateList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TemplateStart | null>(null);
  useEffect(() => {
    void fetchPoTemplates()
      .then(setList)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load templates.')));
  }, []);
  const manage = list?.can.manage ?? false;
  const remove = (row: PoTemplate) =>
    Modal.confirm({
      title: `Delete "${row.name}"?`,
      content: 'This cannot be undone. Purchase orders already created from it do not change.',
      okText: 'Delete',
      okButtonProps: { danger: true },
      onOk: () =>
        deletePoTemplate(row.id)
          .then(setList)
          .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to delete.'))),
    });
  return (
    <div className="space-y-4">
      <PageTitle
        title="PO templates"
        subtitle="Save the vendor, terms, GST and charges you use often, then start a purchase order from them."
        actions={
          manage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing({})}>
              New template
            </Button>
          ) : null
        }
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <section className="table-card">
        <Table<PoTemplate>
          rowKey="id"
          className="lead-table"
          loading={!list && !error}
          dataSource={list?.templates ?? []}
          pagination={false}
          scroll={{ x: 960 }}
          locale={{ emptyText: 'No templates yet. Create one here, or use "Save as template" on a purchase order.' }}
          columns={[
            {
              title: 'Template',
              key: 'name',
              render: (_v, row) => (
                <span className="client-text">
                  <strong>
                    {row.name}
                    {row.active ? '' : ' (off)'}
                  </strong>
                  <span>{row.description}</span>
                </span>
              ),
            },
            { title: 'Vendor', key: 'vendor', width: 190, render: (_v, row) => row.vendor?.name ?? 'Any vendor' },
            { title: 'Payment', key: 'payment', width: 170, ellipsis: true, render: (_v, row) => row.paymentTerms ?? '—' },
            { title: 'Delivery', key: 'days', width: 90, render: (_v, row) => (row.deliveryDays === null ? '—' : `${row.deliveryDays} days`) },
            { title: 'GST', key: 'tax', width: 70, align: 'right', render: (_v, row) => `${Number(row.taxPercent)}%` },
            { title: 'Charges', key: 'charges', width: 110, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(String(row.charges.reduce((sum, charge) => sum + Number(charge.amount), 0)))}</span> },
            {
              title: '',
              key: 'actions',
              width: 190,
              render: (_v, row) =>
                manage ? (
                  <span className="flex gap-2">
                    <Button size="small" type="primary" disabled={!row.active} onClick={() => navigate('/procurement/purchase-orders/new', { state: { templateId: row.id } })}>
                      Use
                    </Button>
                    <Button size="small" icon={<EditOutlined />} aria-label={`Edit ${row.name}`} onClick={() => setEditing(templateStart(row))} />
                    <Button size="small" danger icon={<DeleteOutlined />} aria-label={`Delete ${row.name}`} onClick={() => remove(row)} />
                  </span>
                ) : null,
            },
          ]}
        />
      </section>
      <TemplateDialog start={editing} onClose={() => setEditing(null)} onSaved={setList} />
    </div>
  );
}
