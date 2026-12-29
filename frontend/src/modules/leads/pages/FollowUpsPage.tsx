import { CalendarOutlined, ClockCircleOutlined, ExclamationCircleFilled, EyeOutlined, MessageOutlined, PhoneOutlined } from '@ant-design/icons';
import { LEAD_STATUS_LABELS, type FollowUpBucket, type FollowUpQueue, type FollowUpQueueItem, type LeadOwnerOption } from '@sipl/shared';
import { Button, Select, Table } from 'antd';
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useLeadAccess } from '@/modules/leads/access';
import { FollowUpModal } from '@/modules/leads/components/FollowUpModal';
import { formatDisplayDate } from '@/modules/leads/format';
import { fetchFollowUpQueue } from '@/modules/leads/services/follow-up-api';
import { fetchLeadOwners } from '@/modules/leads/services/lead-api';

type Scope = 'all' | FollowUpBucket;

const BUCKETS: { key: FollowUpBucket; label: string; tone: string; icon: ReactNode; caption: (days: number) => string }[] = [
  { key: 'overdue', label: 'Overdue', tone: 'red', icon: <ExclamationCircleFilled />, caption: () => 'Past the follow-up date' },
  { key: 'today', label: 'Due today', tone: 'gold', icon: <ClockCircleOutlined />, caption: () => 'Contact these today' },
  { key: 'upcoming', label: 'Upcoming', tone: 'blue', icon: <CalendarOutlined />, caption: (days) => `Next ${days} days` },
];

export function FollowUpsPage() {
  const navigate = useNavigate();
  const access = useLeadAccess();
  const [scope, setScope] = useState<Scope>('all');
  const [ownerUserId, setOwnerUserId] = useState<string | undefined>(undefined);
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [queue, setQueue] = useState<FollowUpQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logging, setLogging] = useState<FollowUpQueueItem | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    void fetchLeadOwners()
      .then(setOwners)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void fetchFollowUpQueue(ownerUserId ? { scope, ownerUserId } : { scope })
      .then((result) => {
        if (active) {
          setQueue(result);
          setError(null);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(readApiError(reason, 'Unable to load follow-ups.'));
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [scope, ownerUserId, reload]);

  return (
    <div className="space-y-4">
      <PageTitle
        title="Follow-ups"
        subtitle="Reminders for every open lead. Log each conversation so nothing slips."
        actions={
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            className="min-w-56"
            placeholder="All owners"
            value={ownerUserId}
            onChange={setOwnerUserId}
            options={owners.map((owner) => ({ value: owner.id, label: owner.name }))}
          />
        }
      />

      <div className="stat-grid stat-grid-3">
        {BUCKETS.map((bucket) => (
          <button
            key={bucket.key}
            type="button"
            className={`stat-card tone-${bucket.tone}${scope === bucket.key ? ' is-selected' : ''}`}
            onClick={() => {
              setScope((current) => (current === bucket.key ? 'all' : bucket.key));
            }}
          >
            <span className="stat-icon">{bucket.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{bucket.label}</span>
              <span className="stat-value">{queue ? queue.counts[bucket.key] : '–'}</span>
              <span className="stat-meta">{bucket.caption(queue?.upcomingWindowDays ?? 7)}</span>
            </span>
          </button>
        ))}
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <section className="table-card">
        <div className="table-card-head">
          <strong>{scope === 'all' ? 'All due and upcoming' : BUCKETS.find((bucket) => bucket.key === scope)?.label}</strong>
          {scope !== 'all' ? (
            <Button
              size="small"
              onClick={() => {
                setScope('all');
              }}
            >
              Show all
            </Button>
          ) : null}
        </div>
        <Table<FollowUpQueueItem>
          className="lead-table"
          rowKey="leadId"
          loading={loading}
          dataSource={queue?.items ?? []}
          pagination={{ pageSize: 20, hideOnSinglePage: true }}
          scroll={{ x: 1000 }}
          locale={{ emptyText: 'Nothing due. Well done.' }}
          columns={[
            {
              title: 'Due',
              key: 'due',
              width: 170,
              render: (_value, row) => (
                <span className={`icon-text${row.bucket === 'overdue' ? ' is-due' : ''}`}>
                  <CalendarOutlined style={{ color: row.bucket === 'overdue' ? undefined : '#f6a623' }} />
                  <span>
                    {formatDisplayDate(row.nextFollowUpDate)}
                    {row.bucket === 'overdue' ? (
                      <span className="block text-xs">{row.daysOverdue} day{row.daysOverdue === 1 ? '' : 's'} overdue</span>
                    ) : null}
                    {row.bucket === 'today' ? <span className="block text-xs font-semibold text-amber-600">Today</span> : null}
                  </span>
                </span>
              ),
            },
            {
              title: 'Lead',
              key: 'lead',
              width: 200,
              render: (_value, row) => (
                <span className="lead-code">
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/bd/leads/${row.leadId}`);
                    }}
                  >
                    {row.leadCode}
                  </button>
                  <span className="lead-sub">{LEAD_STATUS_LABELS[row.status]}</span>
                </span>
              ),
            },
            {
              title: 'Client / Contact',
              key: 'client',
              render: (_value, row) => (
                <span className="client-text">
                  <strong>{row.companyName}</strong>
                  <span>
                    {row.contactPerson}
                    {row.mobile ? (
                      <>
                        {' · '}
                        <PhoneOutlined /> {row.mobile}
                      </>
                    ) : null}
                  </span>
                </span>
              ),
            },
            { title: 'Project', dataIndex: 'projectName', key: 'projectName', ellipsis: true },
            { title: 'Owner', key: 'owner', width: 160, render: (_value, row) => row.owner.name },
            {
              title: 'Actions',
              key: 'actions',
              width: 190,
              render: (_value, row) => (
                <span className="row-actions">
                  {access.update ? (
                    <Button
                      size="small"
                      type="primary"
                      icon={<MessageOutlined />}
                      onClick={() => {
                        setLogging(row);
                      }}
                    >
                      Log follow-up
                    </Button>
                  ) : null}
                  <button
                    type="button"
                    className="row-action is-primary"
                    aria-label={`Open ${row.leadCode}`}
                    onClick={() => {
                      navigate(`/bd/leads/${row.leadId}`);
                    }}
                  >
                    <EyeOutlined />
                  </button>
                </span>
              ),
            },
          ]}
        />
      </section>

      {logging ? (
        <FollowUpModal
          open
          leadId={logging.leadId}
          leadCode={logging.leadCode}
          onClose={() => {
            setLogging(null);
          }}
          onSaved={() => {
            setLogging(null);
            setReload((value) => value + 1);
          }}
        />
      ) : null}
    </div>
  );
}
