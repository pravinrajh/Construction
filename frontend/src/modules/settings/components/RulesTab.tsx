import { WEEKDAY_LABELS, type CompanyRules, type RuleFieldView } from '@sipl/shared';
import { Alert, Button, Checkbox, Input, InputNumber, message, Select } from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useHrAccess } from '@/modules/leads/access';
import { fetchRules, saveRules } from '@/modules/settings/services/settings-api';

function defaultText(field: RuleFieldView): string {
  if (field.type === 'select') return field.options.find((option) => option.value === field.default)?.label ?? field.default;
  if (field.type === 'days') return field.default.split(',').map((day) => WEEKDAY_LABELS[Number(day)]).join(', ');
  if (field.type !== 'number') return field.default || 'empty';
  const amount = Number(field.default).toLocaleString('en-IN');
  return field.unit === '₹' ? `₹${amount}` : field.unit === '%' ? `${amount}%` : `${amount} ${field.unit}`;
}

function RuleControl({ field, value, disabled, onChange }: { field: RuleFieldView; value: string; disabled: boolean; onChange: (value: string) => void }) {
  switch (field.type) {
    case 'select':
      return <Select className="w-full" aria-label={field.label} disabled={disabled} value={value} options={field.options} onChange={onChange} />;
    case 'number':
      return (
        <InputNumber
          style={{ width: '100%' }}
          aria-label={field.label}
          disabled={disabled}
          min={field.min}
          max={field.max}
          {...(field.integer ? { precision: 0 } : {})}
          {...(field.unit === '₹' ? { prefix: '₹' } : { suffix: field.unit })}
          value={value === '' ? null : Number(value)}
          onChange={(next) => onChange(next === null ? '' : String(next))}
        />
      );
    case 'days':
      return (
        <Checkbox.Group
          disabled={disabled}
          value={value.split(',').filter(Boolean).map(Number)}
          options={WEEKDAY_LABELS.map((label, day) => ({ value: day, label: label.slice(0, 3) }))}
          onChange={(days) => onChange([...days].sort().join(','))}
        />
      );
    case 'time':
      return <Input type="time" aria-label={field.label} disabled={disabled} value={value} onChange={(event) => onChange(event.target.value)} />;
    case 'text':
      return <Input aria-label={field.label} disabled={disabled} maxLength={field.max} value={value} onChange={(event) => onChange(event.target.value)} />;
    case 'prefix':
      return <Input aria-label={field.label} disabled={disabled} maxLength={8} value={value} onChange={(event) => onChange(event.target.value.toUpperCase())} />;
  }
}

export function RulesTab() {
  const hr = useHrAccess();
  const [rules, setRules] = useState<CompanyRules | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void fetchRules()
      .then(setRules)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load the rules.')));
  }, []);
  if (!rules) return error ? <Alert type="error" showIcon title={error} /> : null;
  const changed = Object.fromEntries(rules.groups.flatMap((group) => group.fields.filter((field) => draft[field.key] !== undefined && draft[field.key] !== field.value).map((field) => [field.key, draft[field.key]!])));
  const count = Object.keys(changed).length;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      setRules(await saveRules(changed));
      setDraft({});
      void message.success('Rules saved.');
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save the rules.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-6">
      {!rules.can.edit ? <Alert type="info" showIcon title="View only. Your role cannot change company rules." /> : null}
      {rules.groups.map((group) => (
        <section key={group.key}>
          <h2 className="text-base font-bold">{group.title}</h2>
          <p className="text-sm text-slate-500">{group.description}</p>
          {group.fields.map((field) => (
            <div key={field.key} className="rule-row">
              <div>
                <strong>{field.label}</strong>
                <small>
                  {field.help} Default: {defaultText(field)}.
                </small>
              </div>
              <RuleControl field={field} value={draft[field.key] ?? field.value} disabled={!rules.can.edit || busy} onChange={(value) => setDraft((current) => ({ ...current, [field.key]: value }))} />
            </div>
          ))}
          {group.key === 'numbering' ? <p className="mt-2 text-sm text-slate-500">Saved format: {rules.sampleCode}</p> : null}
        </section>
      ))}
      {hr.read ? (
        <p className="text-sm">
          Shift times, weekly offs, holidays, leave types and site geofences are in <Link to="/hr/setup">HR setup</Link>.
        </p>
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {rules.can.edit ? (
        <div className="flex items-center gap-3">
          <Button type="primary" disabled={count === 0} loading={busy} onClick={() => void save()}>
            Save rules
          </Button>
          <Button disabled={count === 0 || busy} onClick={() => setDraft({})}>
            Discard changes
          </Button>
          {count > 0 ? <span className="text-sm text-slate-500">{count} unsaved {count === 1 ? 'change' : 'changes'}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
