import { CloudUploadOutlined, DownloadOutlined } from '@ant-design/icons';
import { accountingPaths, type AccountingExportResult, type AccountingOverview } from '@sipl/shared';
import { Alert, Button, Modal, Skeleton, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr, formatInrWhole } from '@/modules/leads/format';
import { data, saveFile } from '@/services/api-data';
import { httpClient } from '@/services/http-client';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Verified invoices and paid payments, handed to the accounting system once (BRD section 9). */
export function TallyTab() {
  const [overview, setOverview] = useState<AccountingOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void data<AccountingOverview>(httpClient.get(accountingPaths.overview))
      .then(setOverview)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the accounting export.')));
  }, []);
  if (!overview) return error ? <Alert type="error" showIcon title={error} /> : <Skeleton active />;
  const { adapter, waiting } = overview;
  if (!adapter || !waiting) return <Alert type="info" showIcon title="Accounting export is switched off." description={<Link to="/settings?tab=rules">Choose the accounting system in Settings</Link>} />;

  const download = (batchId: string, date: string) => saveFile(accountingPaths.file(batchId), `tally-${date.slice(0, 10)}-${batchId.slice(0, 8)}.xml`);
  const run = async (mode: 'FILE' | 'POST') => {
    setBusy(true);
    setError(null);
    try {
      const result = await data<AccountingExportResult>(httpClient.post(accountingPaths.exports, { mode }));
      setOverview(result);
      if (mode === 'FILE') {
        await download(result.batchId, new Date().toISOString());
        void message.success(`File ready. Import it in ${adapter.label}.`);
      } else if (result.failed > 0) {
        setError(`${adapter.label} did not accept ${result.failed} of the entries. The reason is shown against each one; fix it and send again.`);
      } else {
        void message.success(`Sent to ${adapter.label}.`);
      }
    } catch (reason) {
      setError(readApiError(reason, 'Unable to export.'));
    } finally {
      setBusy(false);
    }
  };
  const nothing = waiting.invoices + waiting.payments === 0;
  const rows = [
    ...overview.invoices.map((item) => ({ ...item, kind: 'Purchase', to: `/accounts/invoices/${item.id}` })),
    ...overview.payments.map((item) => ({ ...item, kind: 'Payment', to: `/accounts/invoices/${item.invoiceId}` })),
  ];
  return (
    <div className="space-y-4 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <strong>
            {nothing ? `Everything is in ${adapter.label}` : `${plural(waiting.invoices, 'invoice')} (${formatInrWhole(waiting.invoiceValue)}) and ${plural(waiting.payments, 'payment')} (${formatInrWhole(waiting.paymentValue)}) to send`}
          </strong>
          <p className="m-0 text-sm text-slate-500">
            Only verified invoices and paid payments are sent, each one once. {waiting.vendors > 0 ? `${plural(waiting.vendors, 'new vendor ledger')} will be created. ` : ''}
            <Link to="/settings?tab=rules">Ledger names</Link>
          </p>
        </div>
        {overview.can.export ? (
          <span className="flex flex-wrap gap-2">
            <Button
              type={adapter.canPost ? 'default' : 'primary'}
              icon={<DownloadOutlined />}
              disabled={nothing}
              loading={busy}
              onClick={() =>
                Modal.confirm({
                  title: `Create the ${adapter.label} file?`,
                  content: 'These entries are then marked as exported, so they are not sent twice. You can download the same file again later.',
                  okText: 'Create file',
                  onOk: () => run('FILE'),
                })
              }
            >
              Download XML
            </Button>
            {adapter.canPost ? (
              <Button type="primary" icon={<CloudUploadOutlined />} disabled={nothing} loading={busy} onClick={() => Modal.confirm({ title: `Send to ${adapter.label} now?`, content: `${plural(rows.length, 'voucher')} will be created there.`, okText: 'Send', onOk: () => run('POST') })}>
                Send to {adapter.label}
              </Button>
            ) : null}
          </span>
        ) : null}
      </div>
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Table
        size="small"
        rowKey="id"
        dataSource={rows}
        pagination={{ pageSize: 20, hideOnSinglePage: true }}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: 'Nothing new to send.' }}
        columns={[
          { title: 'Voucher', key: 'kind', dataIndex: 'kind' },
          { title: 'Document', key: 'code', render: (_v, row) => <Link to={row.to}>{row.code}</Link> },
          { title: 'Reference', dataIndex: 'reference', key: 'reference' },
          { title: 'Vendor', dataIndex: 'vendor', key: 'vendor' },
          { title: 'Date', key: 'date', render: (_v, row) => formatDisplayDate(row.date) },
          { title: 'Amount', key: 'amount', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.amount)}</span> },
          { title: 'Last attempt', key: 'error', render: (_v, row) => (row.error ? <span className="text-red-600">{row.error}</span> : '—') },
        ]}
      />
      {overview.batches.length > 0 ? (
        <>
          <h3 className="report-group">Earlier exports</h3>
          <Table
            size="small"
            rowKey="id"
            dataSource={overview.batches}
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            scroll={{ x: 'max-content' }}
            columns={[
              { title: 'When', key: 'when', render: (_v, row) => formatDateTime(row.exportedAt) },
              { title: 'By', key: 'by', render: (_v, row) => row.exportedBy.name },
              { title: 'Contents', key: 'contents', render: (_v, row) => [plural(row.invoices, 'invoice'), plural(row.payments, 'payment'), plural(row.vendors, 'vendor')].join(', ') },
              { title: 'Sent as', key: 'sent', render: (_v, row) => (row.posted ? (row.failed > 0 ? `Sent, ${row.failed} failed` : 'Sent') : 'File') },
              {
                title: '',
                key: 'file',
                render: (_v, row) =>
                  overview.can.export ? (
                    <Button size="small" icon={<DownloadOutlined />} onClick={() => void download(row.id, row.exportedAt).catch((reason: unknown) => setError(readApiError(reason, 'Unable to download.')))}>
                      XML
                    </Button>
                  ) : null,
              },
            ]}
          />
        </>
      ) : null}
    </div>
  );
}
