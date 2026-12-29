import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { WORK_PACKAGE_LABELS, type QuotationLineInput, type QuotationView, type WorkPackage } from '@sipl/shared';
import { Button, Input, Modal, Switch, message } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { PackageTag } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatInr, todayIso } from '@/modules/leads/format';
import { createQuotation, updateQuotation } from '@/modules/tenders/services/tender-api';

type Row = QuotationLineInput & { key: string };

let rowSeed = 0;
const nextKey = () => `row-${(rowSeed += 1)}`;

const QTY = /^\d{1,10}(\.\d{1,3})?$/;
const RATE = /^\d{1,12}(\.\d{1,2})?$/;

/** Preview only. The server recomputes every amount exactly before saving. */
function preview(quantity: string, rate: string): number {
  return QTY.test(quantity) && RATE.test(rate) ? Math.round(Number(quantity) * Number(rate) * 100) / 100 : 0;
}

function blankRow(pkg: WorkPackage): Row {
  return { key: nextKey(), package: pkg, description: '', uom: 'nos', quantity: '1', rate: '0', assumptions: null };
}

export function QuotationEditorModal({
  open,
  tenderId,
  packages,
  draft,
  basis,
  nextLabel,
  onClose,
  onSaved,
}: {
  open: boolean;
  tenderId: string;
  packages: WorkPackage[];
  /** Existing draft to edit. When absent a new version is created. */
  draft?: QuotationView | undefined;
  /** Latest version, used to prefill a new version. */
  basis?: QuotationView | undefined;
  nextLabel: string;
  onClose: () => void;
  onSaved: (saved: QuotationView) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [isFinal, setIsFinal] = useState(false);
  const [quotationDate, setQuotationDate] = useState(todayIso());
  const [taxPercent, setTaxPercent] = useState('18');
  const [changeSummary, setChangeSummary] = useState('');
  const [saving, setSaving] = useState(false);
  const needsSummary = draft ? draft.versionNumber > 1 : Boolean(basis);

  useEffect(() => {
    if (!open) return;
    const source = draft ?? basis;
    setRows(
      source && source.lines.length > 0
        ? source.lines.map((line) => ({
            key: nextKey(),
            package: line.package,
            description: line.description,
            uom: line.uom,
            quantity: line.quantity.replace(/\.?0+$/, ''),
            rate: line.rate,
            assumptions: line.assumptions,
          }))
        : packages.map((pkg) => blankRow(pkg)),
    );
    setIsFinal(draft?.isFinal ?? false);
    setQuotationDate(draft?.quotationDate ?? todayIso());
    setTaxPercent(source?.taxPercent.replace(/\.00$/, '') ?? '18');
    setChangeSummary(draft?.changeSummary ?? '');
  }, [open, draft, basis, packages]);

  const totals = useMemo(() => {
    const byPackage = new Map<WorkPackage, number>();
    let subtotal = 0;
    for (const row of rows) {
      const amount = preview(row.quantity, row.rate);
      subtotal += amount;
      byPackage.set(row.package, (byPackage.get(row.package) ?? 0) + amount);
    }
    const tax = Math.round(subtotal * (Number(taxPercent) || 0)) / 100;
    return { byPackage, subtotal, tax, total: subtotal + tax };
  }, [rows, taxPercent]);

  const update = (key: string, patch: Partial<Row>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const problems = rows.filter(
    (row) => row.description.trim().length < 2 || !row.uom.trim() || !QTY.test(row.quantity) || Number(row.quantity) <= 0 || !RATE.test(row.rate),
  ).length;

  const save = async () => {
    if (rows.length === 0) {
      void message.warning('Add at least one line.');
      return;
    }
    if (problems > 0) {
      void message.warning(`${problems} line${problems === 1 ? ' needs' : 's need'} a description, unit, quantity above 0 and a valid rate.`);
      return;
    }
    if (needsSummary && changeSummary.trim().length === 0) {
      void message.warning('Describe what changed from the previous version.');
      return;
    }
    setSaving(true);
    const input = {
      isFinal,
      quotationDate,
      taxPercent,
      changeSummary: changeSummary.trim() || null,
      lines: rows.map(({ key: _key, ...line }) => ({ ...line, description: line.description.trim(), uom: line.uom.trim(), assumptions: line.assumptions?.trim() || null })),
    };
    try {
      const saved = draft ? await updateQuotation(tenderId, draft.id, input) : await createQuotation(tenderId, input);
      void message.success(`${saved.label} saved as draft.`);
      onSaved(saved);
    } catch (reason) {
      void message.error(readApiError(reason, 'Unable to save the quotation.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      width={1180}
      title={draft ? `Edit ${draft.label} (draft)` : `New quotation version · ${isFinal ? 'Final' : nextLabel}`}
      okText="Save draft"
      confirmLoading={saving}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void save();
      }}
    >
      <div className="quote-editor-head">
        <label>
          <span>Quotation date</span>
          <Input type="date" value={quotationDate} onChange={(event) => setQuotationDate(event.target.value)} />
        </label>
        <label>
          <span>Tax %</span>
          <Input inputMode="decimal" value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)} />
        </label>
        <label className="quote-final">
          <span>Final version</span>
          <span className="flex items-center gap-2">
            <Switch checked={isFinal} onChange={setIsFinal} />
            <small>{isFinal ? 'Will be labelled Final. No versions after it.' : `Will be labelled ${draft?.label ?? nextLabel}.`}</small>
          </span>
        </label>
        <label className="quote-summary">
          <span>Changes from previous version{needsSummary ? ' (required)' : ''}</span>
          <Input
            value={changeSummary}
            maxLength={5000}
            placeholder={needsSummary ? 'e.g. Revised ceiling rate after negotiation' : 'Optional for the first version'}
            onChange={(event) => setChangeSummary(event.target.value)}
          />
        </label>
      </div>

      {packages.map((pkg) => {
        const pkgRows = rows.filter((row) => row.package === pkg);
        return (
          <section key={pkg} className="quote-package">
            <header>
              <PackageTag value={pkg} />
              <span className="money">{formatInr(String(totals.byPackage.get(pkg) ?? 0))}</span>
            </header>
            <div className="quote-grid quote-grid-head">
              <span>Description / specification</span>
              <span>UOM</span>
              <span>Qty</span>
              <span>Rate (₹)</span>
              <span>Amount</span>
              <span>Assumptions</span>
              <span />
            </div>
            {pkgRows.map((row) => (
              <div key={row.key} className="quote-grid">
                <Input
                  value={row.description}
                  status={row.description.trim().length < 2 ? 'warning' : ''}
                  placeholder={`${WORK_PACKAGE_LABELS[pkg]} item`}
                  onChange={(event) => update(row.key, { description: event.target.value })}
                />
                <Input value={row.uom} onChange={(event) => update(row.key, { uom: event.target.value })} />
                <Input
                  inputMode="decimal"
                  value={row.quantity}
                  status={QTY.test(row.quantity) && Number(row.quantity) > 0 ? '' : 'error'}
                  onChange={(event) => update(row.key, { quantity: event.target.value })}
                />
                <Input
                  inputMode="decimal"
                  value={row.rate}
                  status={RATE.test(row.rate) ? '' : 'error'}
                  onChange={(event) => update(row.key, { rate: event.target.value })}
                />
                <span className="money text-right">{formatInr(String(preview(row.quantity, row.rate)))}</span>
                <Input value={row.assumptions ?? ''} onChange={(event) => update(row.key, { assumptions: event.target.value })} />
                <Button
                  type="text"
                  danger
                  aria-label="Remove line"
                  icon={<DeleteOutlined />}
                  onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                />
              </div>
            ))}
            <Button type="dashed" size="small" icon={<PlusOutlined />} onClick={() => setRows((current) => [...current, blankRow(pkg)])}>
              Add {WORK_PACKAGE_LABELS[pkg]} line
            </Button>
          </section>
        );
      })}

      <div className="quote-totals">
        <span>Subtotal</span>
        <strong>{formatInr(String(totals.subtotal))}</strong>
        <span>Tax ({taxPercent || 0}%)</span>
        <strong>{formatInr(String(totals.tax))}</strong>
        <span className="quote-grand">Total</span>
        <strong className="quote-grand">{formatInr(String(totals.total))}</strong>
      </div>
    </Modal>
  );
}

