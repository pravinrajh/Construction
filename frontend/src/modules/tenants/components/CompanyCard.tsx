import { ArrowRightOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { CompanyMembership } from '@/modules/auth/types/auth';

type CompanyCardProps = {
  company: CompanyMembership;
  active: boolean;
  loading: boolean;
  onSelect: (tenantId: string) => void;
};

function sentence(code: string): string {
  const words = code.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.slice(0, 2).map((word) => word.charAt(0)).join('') : name.slice(0, 2)).toUpperCase();
}

export function CompanyCard({ company, active, loading, onSelect }: CompanyCardProps) {
  const blocked =
    company.tenantStatus !== 'ACTIVE'
      ? `Company is ${sentence(company.tenantStatus).toLowerCase()}`
      : company.membershipStatus !== 'ACTIVE'
        ? `Your access is ${sentence(company.membershipStatus).toLowerCase()}`
        : null;

  return (
    <article className={`company-row${blocked ? ' is-blocked' : ''}`}>
      <span className="company-row-mark" aria-hidden="true">
        {initials(company.name)}
      </span>
      <div className="company-row-text">
        <h3>{company.name}</h3>
        <p>{[company.code, ...company.roles.map(sentence)].join(' · ')}</p>
        {blocked ? <p className="company-row-blocked">{blocked}</p> : null}
      </div>
      <Button
        type="primary"
        size="large"
        icon={<ArrowRightOutlined />}
        iconPlacement="end"
        loading={loading}
        disabled={blocked !== null}
        onClick={() => {
          onSelect(company.tenantId);
        }}
      >
        {active ? 'Continue' : 'Open'}
      </Button>
    </article>
  );
}
