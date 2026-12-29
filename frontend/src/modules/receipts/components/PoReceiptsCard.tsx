import { FileAddOutlined, InboxOutlined } from '@ant-design/icons';
import type { PoReceipts } from '@sipl/shared';
import { Button, Card, Table } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GrnTrail, InvoiceTrail, newInvoicePath, NextSteps, qty, StageStrip } from '@/modules/receipts/components/PoTrail';
import { fetchPoReceipts } from '@/modules/receipts/services/receipts-api';

const RECEIPT_LABELS: Record<PoReceipts['receiptStatus'], string> = { NOT_RECEIVED: 'Nothing received yet', PARTIAL: 'Partly received', RECEIVED: 'Fully received' };

/** Deliveries (GRNs), supplier invoices, what is left and what comes next on a purchase order. Hidden for users without access. */
export function PoReceiptsCard({ poId, version }: { poId: string; version: string }) {
  const navigate = useNavigate();
  const [receipts, setReceipts] = useState<PoReceipts | null>(null);
  useEffect(() => {
    void fetchPoReceipts(poId)
      .then(setReceipts)
      .catch(() => setReceipts(null));
  }, [poId, version]);
  if (!receipts) return null;
  const nothing = receipts.grns.length === 0 && receipts.invoices.length === 0;
  if (nothing && receipts.po.status !== 'RELEASED') return null;
  const billable = receipts.grns.filter((grn) => grn.canInvoice);
  return (
    <Card
      title={`Deliveries and invoices · ${RECEIPT_LABELS[receipts.receiptStatus]}`}
      extra={
        <span className="flex flex-wrap gap-2">
          {receipts.can.receive ? (
            <Button size="small" icon={<InboxOutlined />} onClick={() => navigate(`/stores/grns/new?poId=${poId}`)}>
              Record delivery
            </Button>
          ) : null}
          {receipts.can.invoice && billable.length > 1 ? (
            <Button size="small" icon={<FileAddOutlined />} onClick={() => navigate(newInvoicePath(poId, billable.map((grn) => grn.id)))}>
              Invoice {billable.length} GRNs together
            </Button>
          ) : null}
        </span>
      }
    >
      <div className="flex flex-col gap-5">
        <StageStrip totals={receipts.totals} />
        <NextSteps steps={receipts.next} poId={poId} />
        <section>
          <h3 className="pt-heading">Quantities</h3>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={receipts.lines}
            scroll={{ x: 560 }}
            columns={[
              { title: 'Item', key: 'item', render: (_v, line) => line.description },
              { title: 'Ordered', key: 'ordered', width: 95, align: 'right', render: (_v, line) => `${qty(line.orderedQty)} ${line.uom}` },
              {
                title: 'Accepted',
                key: 'accepted',
                width: 90,
                align: 'right',
                render: (_v, line) => (
                  <span className="flex flex-col items-end">
                    {qty(line.acceptedQty)}
                    {Number(line.pendingQty) > 0 ? <span className="text-xs text-amber-700">+{qty(line.pendingQty)} in review</span> : null}
                    {Number(line.rejectedQty) > 0 ? <span className="text-xs text-red-600">{qty(line.rejectedQty)} rejected</span> : null}
                  </span>
                ),
              },
              { title: 'To receive', key: 'balance', width: 85, align: 'right', render: (_v, line) => <strong>{qty(line.balanceQty)}</strong> },
              { title: 'Invoiced', key: 'billed', width: 80, align: 'right', render: (_v, line) => qty(line.billedQty) },
              { title: 'To invoice', key: 'toInvoice', width: 80, align: 'right', render: (_v, line) => <strong>{qty(line.toInvoiceQty)}</strong> },
            ]}
          />
        </section>
        {receipts.grns.length > 0 ? (
          <section>
            <h3 className="pt-heading">GRNs ({receipts.grns.length})</h3>
            <GrnTrail poId={poId} grns={receipts.grns} canInvoice={receipts.can.invoice} openInvoices={receipts.can.openInvoices} />
          </section>
        ) : null}
        {receipts.invoices.length > 0 ? (
          <section>
            <h3 className="pt-heading">Supplier invoices ({receipts.invoices.length})</h3>
            <InvoiceTrail invoices={receipts.invoices} open={receipts.can.openInvoices} />
          </section>
        ) : null}
      </div>
    </Card>
  );
}
