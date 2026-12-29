import { UserAddOutlined } from '@ant-design/icons';
import type { MembersView, MemberView } from '@sipl/shared';
import { Alert, Button, Form, Input, message, Modal, Popconfirm, Select, Table, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useAppSelector } from '@/app/store/hooks';
import { readApiError } from '@/modules/auth/services/auth-api';
import { SimpleFormModal } from '@/modules/hr/components/HrWidgets';
import { formatDateTime, formatDisplayDate } from '@/modules/leads/format';
import { fetchMembers, inviteMember, setMemberRoles, setMemberStatus } from '@/modules/settings/services/settings-api';

const STATUS = { ACTIVE: 'Active', INVITED: 'Invited', SUSPENDED: 'Suspended', REMOVED: 'Removed' } as const;

export function MembersTab() {
  const tenantId = useAppSelector((state) => state.tenant.activeTenant?.id);
  const [view, setView] = useState<MembersView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<MemberView | null>(null);
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const load = () =>
    fetchMembers()
      .then(setView)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to load users.')));
  useEffect(() => {
    void load();
  }, []);
  if (!view) return error ? <Alert type="error" showIcon title={error} /> : null;
  const changeStatus = async (member: MemberView, status: 'ACTIVE' | 'SUSPENDED') => {
    setError(null);
    try {
      setView(await setMemberStatus(member.membershipId, status));
      void message.success(status === 'ACTIVE' ? 'Access restored.' : 'Access suspended.');
    } catch (reason) {
      setError(readApiError(reason, 'Unable to change access.'));
    }
  };
  return (
    <div className="space-y-4">
      {view.can.invite ? (
        <Button type="primary" icon={<UserAddOutlined />} onClick={() => setInviting(true)}>
          Invite user
        </Button>
      ) : null}
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Table<MemberView>
        size="middle"
        rowKey="membershipId"
        pagination={false}
        scroll={{ x: 'max-content' }}
        dataSource={view.members}
        columns={[
          {
            title: 'User',
            key: 'user',
            render: (_v, row) => (
              <div>
                <strong>{row.user.name}</strong>
                {row.isMe ? ' (you)' : ''}
                <div className="text-sm text-slate-500">{row.user.email}</div>
              </div>
            ),
          },
          { title: 'Roles', key: 'roles', render: (_v, row) => row.roles.map((role) => role.name).join(', ') || 'No role' },
          { title: 'Status', key: 'status', render: (_v, row) => <span className={`status-pill report-status ${row.status === 'ACTIVE' ? 'is-good' : row.status === 'SUSPENDED' ? 'is-bad' : ''}`}>{STATUS[row.status]}</span> },
          { title: 'Joined', key: 'joined', render: (_v, row) => formatDisplayDate(row.joinedAt) },
          ...(view.can.manage
            ? [
                {
                  title: '',
                  key: 'actions',
                  render: (_v: unknown, row: MemberView) => (
                    <div className="flex gap-2">
                      <Button size="small" onClick={() => setEditing(row)}>
                        Change roles
                      </Button>
                      {row.isMe || row.status === 'INVITED' ? null : row.status === 'SUSPENDED' ? (
                        <Button size="small" onClick={() => void changeStatus(row, 'ACTIVE')}>
                          Reactivate
                        </Button>
                      ) : (
                        <Popconfirm title={`Suspend ${row.user.name}?`} description="They lose access to this company until reactivated." okText="Suspend" onConfirm={() => changeStatus(row, 'SUSPENDED')}>
                          <Button size="small" danger>
                            Suspend
                          </Button>
                        </Popconfirm>
                      )}
                    </div>
                  ),
                },
              ]
            : []),
        ]}
      />
      {view.invitations.length > 0 ? (
        <section>
          <h2 className="mb-2 text-base font-bold">Pending invitations</h2>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            scroll={{ x: 'max-content' }}
            dataSource={view.invitations}
            columns={[
              { title: 'Email', dataIndex: 'email' },
              { title: 'Role', dataIndex: 'role' },
              { title: 'Invited by', key: 'by', render: (_v, row) => row.invitedBy?.name ?? '—' },
              { title: 'Expires', key: 'expires', render: (_v, row) => (row.expired ? 'Expired. Invite again for a new link.' : formatDateTime(row.expiresAt)) },
            ]}
          />
        </section>
      ) : null}
      <SimpleFormModal<{ email: string; roleCode: string }>
        open={inviting}
        title="Invite user"
        okText="Create invitation"
        onClose={() => setInviting(false)}
        onSubmit={async (values) => {
          const result = await inviteMember(tenantId!, { email: values.email.trim(), roleCode: values.roleCode });
          setLink({ email: result.email, url: new URL(result.invitePath, window.location.origin).toString() });
          await load();
        }}
      >
        <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email', message: 'Enter a valid email.' }]}>
          <Input />
        </Form.Item>
        <Form.Item name="roleCode" label="Role" initialValue="member" rules={[{ required: true }]}>
          <Select options={view.roles.map((role) => ({ value: role.code, label: role.name }))} />
        </Form.Item>
      </SimpleFormModal>
      <SimpleFormModal<{ roleIds: string[] }>
        open={editing !== null}
        title={`Roles for ${editing?.user.name ?? ''}`}
        okText="Save roles"
        onClose={() => setEditing(null)}
        onSubmit={async (values) => {
          setView(await setMemberRoles(editing!.membershipId, values.roleIds));
          void message.success('Roles saved.');
        }}
      >
        <Form.Item name="roleIds" label="Roles" initialValue={editing?.roles.map((role) => role.id)} extra="A user with several roles gets the access of all of them." rules={[{ required: true, message: 'Choose at least one role.' }]}>
          <Select mode="multiple" optionFilterProp="label" options={view.roles.map((role) => ({ value: role.id, label: role.name }))} />
        </Form.Item>
      </SimpleFormModal>
      <Modal open={link !== null} title="Invitation created" footer={<Button type="primary" onClick={() => setLink(null)}>Done</Button>} onCancel={() => setLink(null)}>
        <p>No email is sent. Copy this link and send it to {link?.email}. It is shown only once.</p>
        <Typography.Paragraph copyable className="mt-3 break-all">
          {link?.url}
        </Typography.Paragraph>
      </Modal>
    </div>
  );
}
