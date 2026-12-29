import { AuditOutlined, BankOutlined, InboxOutlined, ProjectOutlined, ShoppingCartOutlined, TeamOutlined } from '@ant-design/icons';
import { Outlet } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandMark';

const STAGES = [
  { icon: <TeamOutlined />, title: 'Lead', text: 'Enquiries and follow-ups' },
  { icon: <AuditOutlined />, title: 'Tender', text: 'Quotations and revisions' },
  { icon: <ProjectOutlined />, title: 'Project', text: 'BOQ, plan and indents' },
  { icon: <ShoppingCartOutlined />, title: 'Purchase', text: 'RFQ and purchase orders' },
  { icon: <InboxOutlined />, title: 'Delivery', text: 'Goods received on site' },
  { icon: <BankOutlined />, title: 'Payment', text: 'Invoices and approvals' },
];

export function AuthLayout() {
  return (
    <div className="auth-shell">
      <aside className="auth-side">
        <div className="auth-side-brand">
          <BrandLogo name="MIPL" />
        </div>
        <div className="auth-side-body">
          <p className="auth-side-title">Every job, from first enquiry to final payment.</p>
          <ol className="auth-stages">
            {STAGES.map((stage) => (
              <li key={stage.title}>
                <span className="auth-stage-icon">{stage.icon}</span>
                <span>
                  <strong>{stage.title}</strong>
                  <small>{stage.text}</small>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <p className="auth-side-foot">SIPL Workflow 360</p>
      </aside>
      <main className="auth-main">
        <div className="auth-panel">
          <div className="auth-mobile-brand">
            <BrandLogo name="MIPL" />
          </div>
          <div className="auth-card">
            <Outlet />
          </div>
        </div>
      </main>
    </div>
  );
}
