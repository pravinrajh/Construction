import { PlusOutlined } from '@ant-design/icons';
import { COMPANY_ADMIN_ROLE, type RolesView, type RoleView } from '@sipl/shared';
import { Alert, Button, Checkbox, Drawer, Input, message, Popconfirm, Table } from 'antd';
import { useEffect, useState } from 'react';
import { readApiError } from '@/modules/auth/services/auth-api';
import { createRole, deleteRole, fetchRoles, updateRole } from '@/modules/settings/services/settings-api';

const AREAS: Record<string, string> = {
  company: 'Company and users', members: 'Company and users', roles: 'Company and users', audit: 'Company and users',
  leads: 'Business development', opportunities: 'Business development', tenders: 'Business development',
  projects: 'Projects and indents', boq: 'Projects and indents', indents: 'Projects and indents',
  materials: 'Masters', vendors: 'Masters',
  procurement: 'Procurement', po: 'Procurement', grn: 'Stores and accounts', invoices: 'Stores and accounts', payments: 'Stores and accounts',
  hr: 'HR', leave: 'HR',
};
const areaOf = (code: string) => AREAS[code.split('.')[0] ?? ''] ?? 'Other';

type Draft = { id: string | null; name: string; description: string; permissions: string[]; locked: boolean };

export function RolesTab() {
  const [view, setView] = useState<RolesView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  useEffect(() => {
    void fetchRoles()
      .then(setView)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load roles.')));
  }, []);
  if (!view) return error ? <Alert type="error" showIcon title={error} /> : null;
  const areas = [...new Set(view.permissions.map((item) => areaOf(item.code)))];
  const open = (role: RoleView | null) => {
    setFormError(null);
    setDraft({ id: role?.id ?? null, name: role?.name ?? '', description: role?.description ?? '', permissions: role?.permissions ?? [], locked: !view.can.manage || role?.code === COMPANY_ADMIN_ROLE });
  };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setFormError(null);
    const input = { name: draft.name.trim(), description: draft.description.trim() || null, permissions: draft.permissions };
    try {
      setView(draft.id ? await updateRole(draft.id, input) : await createRole(input));
      setDraft(null);
      void message.success('Role saved.');
    } catch (reason) {
      setFormError(readApiError(reason, 'Unable to save the role.'));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (role: RoleView) => {
    setError(null);
    try {
      setView(await deleteRole(role.id));
      void message.success('Role deleted.');
    } catch (reason) {
      setError(readApiError(reason, 'Unable to delete the role.'));
    }
  };
  return (
    <div className="space-y-4">
      {view.can.manage ? (
        <Button type="primary" icon={<PlusOutlined />} onClick={() => open(null)}>
          Add role
        </Button>
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Table<RoleView>
        size="middle"
        rowKey="id"
        pagination={false}
        scroll={{ x: 'max-content' }}
        dataSource={view.roles}
        columns={[
          {
            title: 'Role',
            key: 'name',
            render: (_v, row) => (
              <div>
                <strong>{row.name}</strong>
                {row.isSystem ? <span className="text-sm text-slate-500"> · built in</span> : null}
                {row.description ? <div className="text-sm text-slate-500">{row.description}</div> : null}
              </div>
            ),
          },
          { title: 'Users', dataIndex: 'memberCount', align: 'right' },
          { title: 'Permissions', key: 'permissions', align: 'right', render: (_v, row) => `${row.permissions.length} of ${view.permissions.length}` },
          {
            title: '',
            key: 'actions',
            render: (_v, row) => (
              <div className="flex gap-2">
                <Button size="small" onClick={() => open(row)}>
                  {view.can.manage && row.code !== COMPANY_ADMIN_ROLE ? 'Edit' : 'View'}
                </Button>
                {view.can.manage && !row.isSystem ? (
                  <Popconfirm title={`Delete ${row.name}?`} okText="Delete" onConfirm={() => remove(row)}>
                    <Button size="small" danger>
                      Delete
                    </Button>
                  </Popconfirm>
                ) : null}
              </div>
            ),
          },
        ]}
      />
      <Drawer
        open={draft !== null}
        size="large"
        title={draft?.locked ? draft.name : draft?.id ? 'Edit role' : 'Add role'}
        onClose={() => setDraft(null)}
        footer={
          draft?.locked ? null : (
            <Button type="primary" loading={busy} disabled={(draft?.name.trim().length ?? 0) < 2} onClick={() => void save()}>
              Save role
            </Button>
          )
        }
      >
        {draft ? (
          <div className="space-y-4">
            {draft.locked && view.can.manage ? <Alert type="info" showIcon title="Company Admin always has full access and cannot be changed." /> : null}
            <label className="block">
              Name
              <Input maxLength={150} disabled={draft.locked} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <label className="block">
              Description
              <Input maxLength={500} disabled={draft.locked} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
            </label>
            {areas.map((area) => {
              const codes = view.permissions.filter((item) => areaOf(item.code) === area);
              const chosen = codes.filter((item) => draft.permissions.includes(item.code)).length;
              const toggle = (list: string[], on: boolean) =>
                setDraft({ ...draft, permissions: on ? [...new Set([...draft.permissions, ...list])] : draft.permissions.filter((code) => !list.includes(code)) });
              return (
                <fieldset key={area} className="space-y-1">
                  <Checkbox className="font-bold" disabled={draft.locked} checked={chosen === codes.length} indeterminate={chosen > 0 && chosen < codes.length} onChange={(event) => toggle(codes.map((item) => item.code), event.target.checked)}>
                    {area}
                  </Checkbox>
                  <div className="grid gap-1 pl-6 sm:grid-cols-2">
                    {codes.map((item) => (
                      <Checkbox key={item.code} disabled={draft.locked} checked={draft.permissions.includes(item.code)} onChange={(event) => toggle([item.code], event.target.checked)}>
                        {item.name}
                      </Checkbox>
                    ))}
                  </div>
                </fieldset>
              );
            })}
            {formError ? <Alert type="error" showIcon title={formError} /> : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
