import { SearchOutlined } from '@ant-design/icons';
import { Input } from 'antd';
import { useState } from 'react';
import type { CompanyMembership } from '@/modules/auth/types/auth';
import { CompanyCard } from '@/modules/tenants/components/CompanyCard';

const SEARCH_FROM = 6;

type TenantSelectorProps = {
  companies: CompanyMembership[];
  activeTenantId: string | null;
  pendingTenantId: string | null;
  onSelect: (tenantId: string) => void;
};

export function TenantSelector({ companies, activeTenantId, pendingTenantId, onSelect }: TenantSelectorProps) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const shown = companies.filter((company) => `${company.name} ${company.code}`.toLowerCase().includes(term));

  return (
    <div className="space-y-3">
      {companies.length >= SEARCH_FROM ? (
        <Input
          allowClear
          size="large"
          aria-label="Search companies"
          placeholder="Search by company name or code"
          prefix={<SearchOutlined />}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      ) : null}
      {shown.map((company) => (
        <CompanyCard
          key={company.tenantId}
          company={company}
          active={company.tenantId === activeTenantId}
          loading={pendingTenantId === company.tenantId}
          onSelect={onSelect}
        />
      ))}
      {shown.length === 0 ? <p className="company-none">No company matches “{search.trim()}”.</p> : null}
    </div>
  );
}
