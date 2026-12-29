import { IMPLEMENTED_PERMISSIONS } from '@sipl/shared';
import { Tabs } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { usePermission } from '@/modules/leads/access';
import { NotificationsTab } from '@/modules/notifications/components/NotificationsTab';
import { AuditTab } from '@/modules/settings/components/AuditTab';
import { CompanyTab } from '@/modules/settings/components/CompanyTab';
import { MembersTab } from '@/modules/settings/components/MembersTab';
import { RolesTab } from '@/modules/settings/components/RolesTab';
import { RulesTab } from '@/modules/settings/components/RulesTab';

/** Company settings (BRD sections 5.1, 8 and 9). */
export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const readMembers = usePermission(IMPLEMENTED_PERMISSIONS.membersRead);
  const manageRoles = usePermission(IMPLEMENTED_PERMISSIONS.rolesManage);
  const readAudit = usePermission(IMPLEMENTED_PERMISSIONS.auditRead);
  const people = readMembers || manageRoles;
  const items = [
    { key: 'company', label: 'Company', children: <CompanyTab /> },
    { key: 'rules', label: 'Approvals and rules', children: <RulesTab /> },
    { key: 'notifications', label: 'Notifications', children: <NotificationsTab /> },
    ...(people
      ? [
          { key: 'users', label: 'Users', children: <MembersTab /> },
          { key: 'roles', label: 'Roles and access', children: <RolesTab /> },
        ]
      : []),
    ...(readAudit ? [{ key: 'audit', label: 'Audit log', children: <AuditTab /> }] : []),
  ];
  const wanted = params.get('tab');
  const active = items.some((item) => item.key === wanted) ? wanted! : 'company';
  return (
    <div className="space-y-4">
      <PageTitle title="Settings" subtitle="Company profile, approval rules, users and access." />
      <section className="table-card settings-card">
        <Tabs activeKey={active} destroyOnHidden onChange={(tab) => setParams({ tab })} items={items} />
      </section>
    </div>
  );
}
