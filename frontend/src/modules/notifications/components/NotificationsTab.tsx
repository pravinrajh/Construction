import type { NotificationSettings } from '@sipl/shared';
import { Alert, Button, Checkbox, Select, Switch, message } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { fetchNotificationSettings, saveNotificationSettings } from '@/modules/notifications/services/notifications-api';

/** Which events notify people, by which channel, and who else gets them (BRD section 9). */
export function NotificationsTab() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const accept = (next: NotificationSettings) => {
    setSettings(next);
    setSaved(JSON.stringify(next));
  };
  useEffect(() => {
    void fetchNotificationSettings()
      .then(accept)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load notification settings.')));
  }, []);
  if (!settings) return error ? <Alert type="error" showIcon title={error} /> : null;
  const locked = !settings.can.edit || busy;
  const change = (key: string, values: Partial<NotificationSettings['events'][number]>) =>
    setSettings({ ...settings, events: settings.events.map((event) => (event.key === key ? { ...event, ...values } : event)) });
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      accept(await saveNotificationSettings({ email: settings.email.enabled, events: settings.events.map(({ key, enabled, email, roleIds }) => ({ key, enabled, email, roleIds })) }));
      void message.success('Notification settings saved.');
    } catch (reason) {
      setError(readApiError(reason, 'Unable to save.'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      {!settings.can.edit ? <Alert type="info" showIcon title="View only. Your role cannot change notifications." /> : null}
      <div className="rule-row">
        <div>
          <strong>Send emails too</strong>
          <small>{settings.email.configured ? 'Everyone always sees notifications under the bell.' : 'No mail server is set up yet, so nothing is emailed. Ask your administrator to add the SMTP settings on the server.'}</small>
        </div>
        <span>
          <Switch aria-label="Send emails too" checked={settings.email.enabled} disabled={locked} onChange={(enabled) => setSettings({ ...settings, email: { ...settings.email, enabled } })} />
        </span>
      </div>
      {settings.events.map((event) => (
        <div key={event.key} className="rule-row">
          <div>
            <strong>{event.label}</strong>
            <small>{event.help}</small>
            <small>Goes to: {event.to}</small>
          </div>
          <div className="flex flex-col gap-2">
            <span className="flex flex-wrap gap-4">
              <Checkbox checked={event.enabled} disabled={locked} onChange={(change_) => change(event.key, { enabled: change_.target.checked })}>
                On
              </Checkbox>
              <Checkbox checked={event.email} disabled={locked || !event.enabled || !settings.email.enabled} onChange={(change_) => change(event.key, { email: change_.target.checked })}>
                Email
              </Checkbox>
            </span>
            {event.personal ? null : (
              <Select
                mode="multiple"
                allowClear
                optionFilterProp="label"
                aria-label={`Also notify, for ${event.label}`}
                placeholder="Also notify these roles"
                disabled={locked || !event.enabled}
                value={event.roleIds}
                onChange={(roleIds: string[]) => change(event.key, { roleIds })}
                options={settings.roles.map((role) => ({ value: role.id, label: role.name }))}
              />
            )}
          </div>
        </div>
      ))}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      {settings.can.edit ? (
        <Button type="primary" loading={busy} disabled={JSON.stringify(settings) === saved} onClick={() => void save()}>
          Save notifications
        </Button>
      ) : null}
    </div>
  );
}
