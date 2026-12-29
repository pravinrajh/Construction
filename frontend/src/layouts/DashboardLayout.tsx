import {
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  DatabaseOutlined,
  DownOutlined,
  FormOutlined,
  ShopOutlined,
  TagsOutlined,
  FileDoneOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FundOutlined,
  HomeOutlined,
  IdcardOutlined,
  ScheduleOutlined,
  InboxOutlined,
  LogoutOutlined,
  MenuOutlined,
  NodeIndexOutlined,
  MoneyCollectOutlined,
  SearchOutlined,
  SettingOutlined,
  SnippetsOutlined,
  SolutionOutlined,
  ShoppingCartOutlined,
  SwapOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { Dropdown } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandMark';
import { logoutThunk } from '@/modules/auth/redux/session';
import { useAccountsAccess, useBdAccess, useHrAccess, useLeadAccess, useMasterAccess, usePayrollAccess, useProcurementAccess, useStoresAccess } from '@/modules/leads/access';
import { NotificationBell } from '@/modules/notifications/components/NotificationBell';
import { useAppDispatch, useAppSelector } from '@/app/store/hooks';

const BRAND_NAME = 'MIPL';

type NavItem = {
  key: string;
  label: string;
  icon: ReactNode;
};

function initialsOf(value: string): string {
  const parts = value.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}

function NavButton({
  item,
  active,
  onClick,
}: {
  item: NavItem;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={`side-nav-item${active ? ' is-active' : ''}`}
      onClick={onClick}
    >
      <span className="side-nav-icon">{item.icon}</span>
      <span className="side-nav-label">{item.label}</span>
    </button>
  );
}

type NavLinkItem = { path: string; label: string; icon: ReactNode; exact?: boolean };

/** A menu heading that opens to show its pages: by itself on one of them, otherwise on a click. Shows nothing when the user may open none. */
function NavGroup({ label, icon, links, pathname, onOpen }: { label: string; icon: ReactNode; links: NavLinkItem[]; pathname: string; onOpen: (path: string) => void }) {
  const isActive = (link: NavLinkItem) => pathname === link.path || (!link.exact && pathname.startsWith(`${link.path}/`));
  const active = links.some(isActive);
  /** A click counts until the user enters or leaves the group. */
  const [clicked, setClicked] = useState<{ active: boolean } | null>(null);
  const flipped = clicked?.active === active;
  const open = flipped ? !active : active;
  if (links.length === 0) return null;
  return (
    <div className="side-group">
      <button type="button" className={`side-group-head${active ? ' is-active' : ''}`} aria-expanded={open} onClick={() => setClicked(flipped ? null : { active })}>
        <span className="side-nav-icon">{icon}</span>
        <span className="side-nav-label">{label}</span>
        <DownOutlined className={`side-group-caret${open ? ' is-open' : ''}`} />
      </button>
      {open ? (
        <div className="side-group-items">
          {links.map((link) => (
            <button key={link.path} type="button" className={`side-sub-item${isActive(link) ? ' is-active' : ''}`} aria-current={isActive(link) ? 'page' : undefined} onClick={() => onOpen(link.path)}>
              {link.icon}
              <span className="side-nav-label">{link.label}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function DashboardLayout() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAppSelector((state) => state.auth.user);
  const tenant = useAppSelector((state) => state.tenant.activeTenant);
  const roles = useAppSelector((state) => state.user.roles);
  const leads = useLeadAccess();
  const bd = useBdAccess();
  const masters = useMasterAccess();
  const procurement = useProcurementAccess();
  const stores = useStoresAccess();
  const accounts = useAccountsAccess();
  const hr = useHrAccess();
  const payroll = usePayrollAccess();
  /** Phones: the menu is open on this page only, so choosing a page closes it. */
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  const bdLinks = [
    ...(leads.read
      ? [
          { path: '/bd/leads', label: 'Lead Management', icon: <CheckCircleOutlined /> },
          { path: '/bd/follow-ups', label: 'Follow-ups', icon: <CalendarOutlined /> },
        ]
      : []),
    ...(bd.opportunitiesRead ? [{ path: '/bd/opportunities', label: 'Opportunities', icon: <FundOutlined /> }] : []),
    ...(bd.tendersRead ? [{ path: '/bd/tenders', label: 'Tenders & Quotes', icon: <FileTextOutlined /> }] : []),
  ];
  const buyLinks = [
    ...(procurement.read
      ? [
          { path: '/procurement', exact: true, label: 'Indents to buy', icon: <SolutionOutlined /> },
          { path: '/procurement/rfqs', label: 'RFQ', icon: <FileSearchOutlined /> },
          { path: '/procurement/purchase-orders', label: 'Purchase orders', icon: <FileDoneOutlined /> },
          { path: '/procurement/po-templates', label: 'PO templates', icon: <SnippetsOutlined /> },
        ]
      : []),
    ...(stores.read
      ? [
          { path: '/procurement/tracker', label: 'PO tracker', icon: <NodeIndexOutlined /> },
          { path: '/stores', label: 'GRN', icon: <InboxOutlined /> },
        ]
      : []),
    ...(accounts.read ? [{ path: '/accounts', label: 'Accounts', icon: <DatabaseOutlined /> }] : []),
  ];
  const displayName = [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'User';
  const roleLabel = roles[0] ?? (user?.platformRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Member');

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const signOut = () => {
    void dispatch(logoutThunk()).then(() => {
      navigate('/login');
    });
  };

  return (
    <div className="app-shell">
      <aside className={`app-sider${menuPath === location.pathname ? ' is-open' : ''}`}>
        <div className="app-brand">
          <BrandLogo name={BRAND_NAME} />
          <button type="button" className="side-toggle" aria-expanded={menuPath === location.pathname} onClick={() => setMenuPath(menuPath === location.pathname ? null : location.pathname)}>
            <MenuOutlined /> Menu
          </button>
        </div>
        <nav className="side-nav">
          <NavButton
            item={{ key: 'dashboard', label: 'Dashboard', icon: <HomeOutlined /> }}
            active={location.pathname === '/'}
            onClick={() => {
              navigate('/');
            }}
          />
          <NavGroup label="Business Development" icon={<TrophyOutlined />} links={bdLinks} pathname={location.pathname} onOpen={navigate} />
          <NavButton
            item={{ key: 'projects', label: 'Projects', icon: <AppstoreOutlined /> }}
            active={location.pathname.startsWith('/projects')}
            onClick={() => {
              navigate('/projects');
            }}
          />
          <NavButton
            item={{ key: 'indents', label: 'Indents', icon: <FormOutlined /> }}
            active={location.pathname.startsWith('/indents')}
            onClick={() => {
              navigate('/indents');
            }}
          />
          <NavGroup label="Procurement" icon={<ShoppingCartOutlined />} links={buyLinks} pathname={location.pathname} onOpen={navigate} />
          <div className="side-section-label">People</div>
          <NavButton
            item={{ key: 'me', label: 'My workspace', icon: <ScheduleOutlined /> }}
            active={location.pathname === '/me'}
            onClick={() => {
              navigate('/me');
            }}
          />
          {hr.read ? (
            <NavButton
              item={{ key: 'hr', label: 'HR', icon: <IdcardOutlined /> }}
              active={location.pathname.startsWith('/hr')}
              onClick={() => {
                navigate('/hr');
              }}
            />
          ) : null}
          {payroll.read ? (
            <NavButton
              item={{ key: 'payroll', label: 'Payroll', icon: <MoneyCollectOutlined /> }}
              active={location.pathname.startsWith('/payroll')}
              onClick={() => {
                navigate('/payroll');
              }}
            />
          ) : null}
          <div className="side-section-label">Masters</div>
          <NavButton
            item={{ key: 'materials', label: 'Materials', icon: <TagsOutlined /> }}
            active={location.pathname.startsWith('/masters/materials')}
            onClick={() => {
              navigate('/masters/materials');
            }}
          />
          {masters.vendorsRead ? (
            <NavButton
              item={{ key: 'vendors', label: 'Vendors', icon: <ShopOutlined /> }}
              active={location.pathname.startsWith('/masters/vendors')}
              onClick={() => {
                navigate('/masters/vendors');
              }}
            />
          ) : null}
          <div className="side-section-label">Insights</div>
          <NavButton
            item={{ key: 'reports', label: 'Reports', icon: <BarChartOutlined /> }}
            active={location.pathname.startsWith('/reports')}
            onClick={() => {
              navigate('/reports');
            }}
          />
        </nav>
        <div className="side-footer">
          <NavButton
            item={{ key: 'settings', label: 'Settings', icon: <SettingOutlined /> }}
            active={location.pathname.startsWith('/settings')}
            onClick={() => {
              navigate('/settings');
            }}
          />
        </div>
      </aside>

      <div className="app-main">
        <header className="app-header">
          <form
            className="app-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              if (!leads.read) {
                return;
              }
              const term = query.trim();
              navigate(term ? `/bd/leads?q=${encodeURIComponent(term)}` : '/bd/leads');
            }}
          >
            <SearchOutlined className="app-search-icon" />
            <input
              ref={searchRef}
              value={query}
              placeholder="Search leads, clients, projects..."
              aria-label="Search leads"
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
            <kbd>⌘ K</kbd>
          </form>

          <div className="app-header-actions">
            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  {
                    key: 'switch',
                    icon: <SwapOutlined />,
                    label: 'Switch company',
                    onClick: () => {
                      navigate('/tenants/select');
                    },
                  },
                ],
              }}
            >
              <button type="button" className="header-company">
                <BankOutlined />
                <span>{tenant?.name ?? 'Select company'}</span>
                <DownOutlined className="text-xs" />
              </button>
            </Dropdown>

            <NotificationBell key={tenant?.id} />

            <Dropdown
              trigger={['click']}
              menu={{
                items: [
                  { key: 'email', label: <span className="text-slate-500">{user?.email}</span>, disabled: true },
                  { type: 'divider' },
                  {
                    key: 'switch',
                    icon: <SwapOutlined />,
                    label: 'Switch company',
                    onClick: () => {
                      navigate('/tenants/select');
                    },
                  },
                  { key: 'logout', icon: <LogoutOutlined />, label: 'Sign out', danger: true, onClick: signOut },
                ],
              }}
            >
              <button type="button" className="header-user">
                <span className="header-avatar">{initialsOf(displayName)}</span>
                <span className="header-user-text">
                  <strong>{displayName}</strong>
                  <small>{roleLabel}</small>
                </span>
                <DownOutlined className="text-xs" />
              </button>
            </Dropdown>
          </div>
        </header>
        <main className="app-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
