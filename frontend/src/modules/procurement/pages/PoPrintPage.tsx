import { ArrowLeftOutlined, PrinterOutlined } from '@ant-design/icons';
import { PO_CHARGE_LABELS, type PoDetail } from '@sipl/shared';
import { Alert, Button } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDisplayDate, formatInr } from '@/modules/leads/format';
import { fetchPurchaseOrder } from '@/modules/procurement/services/procurement-api';

/** The purchase order as the vendor receives it, laid out to print or save as PDF. */
export function PoPrintPage() {
  const { poId = '' } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<PoDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetchPurchaseOrder(poId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this purchase order.')));
  }, [poId]);
  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { po, company, vendor, project } = detail;
  const final = po.status === 'APPROVED' || po.status === 'RELEASED';
  const approver = detail.approvals.filter((step) => step.round === po.round && step.status === 'APPROVED').at(-1);
  const facts: [string, string][] = [
    ['Order date', formatDisplayDate(new Date(po.approvedAt ?? po.createdAt).toLocaleDateString('en-CA'))],
    ['Delivery date', formatDisplayDate(po.deliveryDate)],
    ['Project', project ? `${project.code} · ${project.name}` : '—'],
    ['Deliver to', po.deliveryLocation],
    ['Payment terms', po.paymentTerms ?? '—'],
    ['Prepared by', po.createdBy.name],
  ];
  return (
    <div className="space-y-4">
      <div className="no-print">
        <PageTitle
          title={`Print ${po.displayCode}`}
          subtitle={vendor?.legalName}
          actions={
            <>
              <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/procurement/purchase-orders/${po.id}`)}>
                Back
              </Button>
              <Button type="primary" icon={<PrinterOutlined />} onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            </>
          }
        />
      </div>
      {final ? null : <Alert type="warning" showIcon title={po.status === 'CANCELLED' ? 'Cancelled. Do not send this order.' : 'Not approved yet. Do not send this order to the vendor.'} />}
      <article className="payslip po-paper">
        <header>
          <span>
            <strong>{company.name}</strong>
            {[company.address, company.contact, company.registrationNumber ? `Registration ${company.registrationNumber}` : null].filter(Boolean).map((line) => (
              <small key={line}>{line}</small>
            ))}
          </span>
          <span className="po-paper-code">
            <strong>Purchase order</strong>
            <span>{po.displayCode}</span>
          </span>
        </header>
        <section className="po-paper-vendor">
          <small>To</small>
          <strong>{vendor?.legalName ?? '—'}</strong>
          {[vendor?.address, vendor?.contact, vendor?.gstin ? `GSTIN ${vendor.gstin}` : null].filter(Boolean).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </section>
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="po-paper-lines">
          <table>
            <thead>
              <tr>
                <th scope="col">No.</th>
                <th scope="col">Item</th>
                <th scope="col" className="num">Quantity</th>
                <th scope="col" className="num">Rate</th>
                <th scope="col" className="num">GST</th>
                <th scope="col" className="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              {detail.lines.map((line, index) => (
                <tr key={line.id}>
                  <td>{index + 1}</td>
                  <td>
                    {line.description}
                    {line.material ? <small>{line.material.code}</small> : null}
                  </td>
                  <td className="num">
                    {Number(line.quantity).toLocaleString('en-IN')} {line.uom}
                  </td>
                  <td className="num">{formatInr(line.rate)}</td>
                  <td className="num">{Number(line.taxPercent)}%</td>
                  <td className="num">{formatInr(line.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>Subtotal</td>
                <td>{formatInr(po.subtotal)}</td>
              </tr>
              <tr>
                <td colSpan={5}>GST</td>
                <td>{formatInr(po.taxAmount)}</td>
              </tr>
              {detail.charges.map((charge, index) => (
                <tr key={index}>
                  <td colSpan={5}>
                    {PO_CHARGE_LABELS[charge.type]}
                    {charge.description ? ` (${charge.description})` : ''}
                  </td>
                  <td>{formatInr(charge.amount)}</td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
        <footer>
          <span>Order value</span>
          <strong>{formatInr(po.total)}</strong>
        </footer>
        {po.otherTerms ? (
          <section className="po-paper-terms">
            <strong>Terms and conditions</strong>
            <p>{po.otherTerms}</p>
          </section>
        ) : null}
        <section className="po-paper-signs">
          <span>
            {final && approver?.decidedBy ? `Approved by ${approver.decidedBy.name}` : ''}
            <small>For {company.name}</small>
          </span>
          <span>
            <small>Accepted by vendor (name, signature, date)</small>
          </span>
        </section>
      </article>
    </div>
  );
}
