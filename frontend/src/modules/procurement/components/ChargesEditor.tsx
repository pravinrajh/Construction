import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { PO_CHARGE_LABELS, PO_CHARGE_TYPES, type PoCharge } from '@sipl/shared';
import { Button, Input, Select } from 'antd';

export const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
export const QTY = /^\d{1,10}(\.\d{1,3})?$/;
export const isPercent = (value: string) => /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100;

/** What is wrong with the first bad charge, or null when all can be saved. */
export function chargeProblem(charges: readonly PoCharge[]): string | null {
  for (const charge of charges) {
    if (charge.type === 'OTHER' && !charge.description?.trim()) return 'Describe the other charge.';
    if (!MONEY.test(charge.amount) || Number(charge.amount) <= 0) return `${PO_CHARGE_LABELS[charge.type]}: enter an amount.`;
  }
  return null;
}

export const cleanCharges = (charges: readonly PoCharge[]): PoCharge[] =>
  charges.map(({ type, description, amount }) => ({ type, description: description?.trim() || null, amount }));

/** Transport, installation and other amounts added to a purchase order. */
export function ChargesEditor({ value, onChange }: { value: PoCharge[]; onChange: (next: PoCharge[]) => void }) {
  return (
    <div className="space-y-2">
      {value.length === 0 ? <p className="lead-empty">No extra charges.</p> : null}
      {value.map((charge, index) => {
        const change = (values: Partial<PoCharge>) => onChange(value.map((item, at) => (at === index ? { ...item, ...values } : item)));
        return (
          <div key={index} className="charge-row">
            <Select aria-label="Charge" value={charge.type} onChange={(type) => change({ type })} options={PO_CHARGE_TYPES.map((type) => ({ value: type, label: PO_CHARGE_LABELS[type] }))} />
            <Input
              aria-label="Description"
              placeholder={charge.type === 'OTHER' ? 'What is it for?' : 'Description (optional)'}
              maxLength={300}
              value={charge.description ?? ''}
              onChange={(event) => change({ description: event.target.value })}
            />
            <Input aria-label="Amount" inputMode="decimal" prefix="₹" value={charge.amount} onChange={(event) => change({ amount: event.target.value })} />
            <Button icon={<DeleteOutlined />} aria-label="Remove charge" onClick={() => onChange(value.filter((_item, at) => at !== index))} />
          </div>
        );
      })}
      <Button icon={<PlusOutlined />} disabled={value.length >= 30} onClick={() => onChange([...value, { type: 'TRANSPORT', description: null, amount: '' }])}>
        Add charge
      </Button>
    </div>
  );
}
