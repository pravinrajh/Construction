import { FileAddOutlined } from '@ant-design/icons';
import type { PendingInvoices } from '@sipl/shared';
import { Alert, Button, Checkbox, Empty } from 'antd';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GrnBillingPill } from '@/components/common/ReceiptPills';
import { useProcurementAccess } from '@/modules/leads/access';
import { formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { newInvoicePath, qty } from '@/modules/receipts/components/PoTrail';

/** Accepted deliveries waiting for a supplier invoice, by PO. Pick one or several GRNs of a PO for one invoice. */
export function PendingInvoicesTab({ pending, error }: { pending: PendingInvoices | null; error: boolean }) {
  const navigate = useNavigate();
  const openPos = useProcurementAccess().read;
  const [picked, setPicked] = useState<{ poId: string; grnIds: string[] } | null>(null);
  if (error) return <Alert className="!mb-4" type="error" showIcon title="Unable to load the GRNs waiting for an invoice." />;
  if (!pending) return null;
  if (pending.groups.length === 0) return <Empty className="!py-10" description="No GRN is waiting for an invoice. A delivery appears here once its GRN is accepted." />;

  const toggle = (poId: string, grnId: string, on: boolean) =>
    setPicked((current) => {
      const own = current?.poId === poId && !pending.oneGrnPerInvoice ? current.grnIds : [];
      const grnIds = on ? [...own, grnId] : own.filter((id) => id !== grnId);
      return grnIds.length > 0 ? { poId, grnIds } : null;
    });

  return (
    <div className="space-y-4 pb-5">
      <p className="text-sm text-slate-600">
        {pending.grnCount} GRN{pending.grnCount === 1 ? '' : 's'} worth <strong className="money">{formatInrWhole(pending.total)}</strong> with GST {pending.grnCount === 1 ? 'is' : 'are'} waiting for an invoice.{' '}
        {pending.canInvoice ? (pending.oneGrnPerInvoice ? 'Company rule: one GRN per invoice.' : 'Tick several GRNs of a PO to put them on one invoice.') : ''}
      </p>
      {pending.groups.map((group) => {
        const chosen = picked?.poId === group.po.id ? picked.grnIds : [];
        const value = group.grns.filter((grn) => chosen.includes(grn.id)).reduce((sum, grn) => sum + Number(grn.toInvoice), 0);
        return (
          <section key={group.po.id} className="pt-group">
            <header>
              <span className="client-text">
                {openPos ? (
                  <button type="button" className="link-button text-left" onClick={() => navigate(`/procurement/purchase-orders/${group.po.id}`)}>
                    {group.po.displayCode}
                  </button>
                ) : (
                  <strong>{group.po.displayCode}</strong>
                )}
                <span>
                  {group.vendor?.name} · {group.project?.code} {group.project?.name}
                </span>
              </span>
              <span className="pt-group-end">
                <span>
                  <strong className="money">{formatInrWhole(group.toInvoice)}</strong> left to invoice
                </span>
                {pending.canInvoice && group.grns.length > 1 ? (
                  <Button type="primary" icon={<FileAddOutlined />} disabled={chosen.length === 0} onClick={() => navigate(newInvoicePath(group.po.id, chosen))}>
                    {chosen.length > 0 ? `Invoice ${chosen.length} GRN${chosen.length === 1 ? '' : 's'} · ${formatInrWhole(String(value))}` : 'Tick GRNs to invoice'}
                  </Button>
                ) : null}
              </span>
            </header>
            <ul>
              {group.grns.map((grn) => (
                <li key={grn.id}>
                  {pending.canInvoice && group.grns.length > 1 ? (
                    <Checkbox aria-label={`Choose ${grn.code}`} checked={chosen.includes(grn.id)} onChange={(event) => toggle(group.po.id, grn.id, event.target.checked)} />
                  ) : null}
                  <span className="client-text pt-grn">
                    <button type="button" className="link-button text-left" onClick={() => navigate(`/stores/grns/${grn.id}`)}>
                      {grn.code}
                    </button>
                    <span>
                      {formatDisplayDate(grn.receiptDate)} · DC {grn.deliveryNote}
                    </span>
                  </span>
                  <span className="pt-left">
                    {grn.left.map((line) => (
                      <span key={line.grnLineId}>
                        {line.description}: <strong>{qty(line.quantity)}</strong> {Number(line.quantity) < Number(line.acceptedQty) ? `of ${qty(line.acceptedQty)} ` : ''}
                        {line.uom}
                      </span>
                    ))}
                  </span>
                  <GrnBillingPill status={grn.billing} />
                  <strong className="money pt-amount">{formatInrWhole(grn.toInvoice)}</strong>
                  {pending.canInvoice ? (
                    <Button size="small" onClick={() => navigate(newInvoicePath(group.po.id, [grn.id]))}>
                      Create invoice
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
