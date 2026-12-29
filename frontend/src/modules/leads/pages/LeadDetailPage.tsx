import {
  ArrowLeftOutlined,
  CalendarOutlined,
  DownloadOutlined,
  EditOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  FlagOutlined,
  InboxOutlined,
  MailOutlined,
  MessageOutlined,
  PhoneOutlined,
  UploadOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUSES, PROJECT_TYPE_LABELS, type LeadHistory, type LeadStatus } from '@sipl/shared';
import { Alert, Button, Card, Input, Modal, Select, Skeleton, Tabs, Timeline } from 'antd';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useLeadAccess } from '@/modules/leads/access';
import { LeadPipelinePanels } from '@/modules/leads/components/LeadPipelinePanels';
import { initialsOf, LeadStatusPill, toneOf } from '@/modules/leads/components/LeadPills';
import { LeadProgress } from '@/modules/leads/components/LeadProgress';
import { formatDateTime, formatDisplayDate, formatInrWhole, isFollowUpDue, todayIso } from '@/modules/leads/format';
import {
  archiveLead,
  downloadLeadDocument,
  fetchLead,
  fetchLeadHistory,
  updateLeadStatus,
  uploadLeadDocument,
  type LeadDetail,
} from '@/modules/leads/services/lead-api';

const FINISHED: readonly LeadStatus[] = ['WON', 'LOST', 'CONVERTED', 'UNQUALIFIED'];

function dayLabel(date: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(todayIso())) / 86_400_000);
  if (days === 0) {
    return 'Today';
  }
  const count = `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;
  return days > 0 ? `In ${count}` : `${count} ago`;
}

function Fact({ label, wide, children }: { label: string; wide?: boolean; children?: ReactNode }) {
  return (
    <div className={wide ? 'is-wide' : undefined}>
      <dt>{label}</dt>
      <dd>{children || <span className="lead-empty">Not added</span>}</dd>
    </div>
  );
}

function Highlight({ tone, icon, label, value, note }: { tone: string; icon: ReactNode; label: string; value: string; note: string }) {
  return (
    <div className={`stat-card report-kpi tone-${tone}`}>
      <span className="stat-icon">{icon}</span>
      <span className="stat-body">
        <span className="stat-label">{label}</span>
        <span className="stat-value lead-highlight-value">{value}</span>
        <span className="stat-meta">{note}</span>
      </span>
    </div>
  );
}

export function LeadDetailPage() {
  const navigate = useNavigate();
  const params = useParams();
  const leadId = params.leadId ?? '';
  const access = useLeadAccess();
  const fileInput = useRef<HTMLInputElement>(null);
  const [detail, setDetail] = useState<LeadDetail | null>(null);
  const [history, setHistory] = useState<LeadHistory | null>(null);
  const [status, setStatus] = useState<LeadStatus>('NEW');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'status' | 'upload' | null>(null);
  const [logging, setLogging] = useState(false);

  async function load(isActive: () => boolean = () => true) {
    const [nextDetail, nextHistory] = await Promise.all([fetchLead(leadId), fetchLeadHistory(leadId)]);
    if (!isActive()) {
      return;
    }
    setDetail(nextDetail);
    setHistory(nextHistory);
    setStatus(nextDetail.lead.status);
  }

  useEffect(() => {
    let active = true;
    setDetail(null);
    setError(null);
    void load(() => active).catch((reason: unknown) => {
      if (active) {
        setError(readApiError(reason, 'Unable to open this lead.'));
      }
    });
    return () => {
      active = false;
    };
  }, [leadId]);

  async function run(kind: 'status' | 'upload', action: () => Promise<unknown>, fallback: string) {
    setBusy(kind);
    setError(null);
    try {
      await action();
      await load();
    } catch (reason) {
      setError(readApiError(reason, fallback));
    } finally {
      setBusy(null);
    }
  }

  const back = (
    <button type="button" className="link-button lead-back" onClick={() => navigate('/bd/leads')}>
      <ArrowLeftOutlined /> All leads
    </button>
  );

  if (!detail) {
    return (
      <div className="space-y-4">
        {back}
        {error ? <Alert type="error" showIcon title={error} /> : <Skeleton active avatar paragraph={{ rows: 8 }} />}
      </div>
    );
  }

  const { lead, documents, duplicateWarnings } = detail;
  const archived = Boolean(lead.archivedAt);
  const canEdit = access.update && !archived;
  const finished = FINISHED.includes(lead.status);
  const overdue = isFollowUpDue(lead.nextFollowUpDate, lead.status, archived);
  const tone = toneOf(lead.companyName);
  const place = [lead.city, lead.state].filter(Boolean).join(', ');
  const phones = [lead.mobile, lead.alternateNumber].filter((value): value is string => Boolean(value));

  return (
    <div className="space-y-4">
      {back}

      <section className="panel lead-hero">
        <div className="lead-hero-top">
          <span className="client-avatar lead-hero-avatar" style={{ color: tone.color, background: tone.bg }} aria-hidden="true">
            {initialsOf(lead.companyName)}
          </span>
          <div className="lead-hero-text">
            <div className="lead-hero-tags">
              <span className="lead-hero-code">{lead.code}</span>
              <LeadStatusPill status={lead.status} archived={archived} />
            </div>
            <h1>{lead.title}</h1>
            <p>
              <span>{lead.companyName}</span>
              {place ? (
                <span className="icon-text">
                  <EnvironmentOutlined />
                  {place}
                </span>
              ) : null}
            </p>
          </div>
          <div className="lead-hero-actions">
            {canEdit ? (
              <Button type="primary" icon={<MessageOutlined />} onClick={() => setLogging(true)}>
                Log follow-up
              </Button>
            ) : null}
            {canEdit ? (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/bd/leads/${lead.id}/edit`)}>
                Edit
              </Button>
            ) : null}
            {access.archive && !archived ? (
              <Button
                danger
                type="text"
                icon={<InboxOutlined />}
                onClick={() => {
                  Modal.confirm({
                    title: `Archive ${lead.code}?`,
                    content: 'The record is kept. It will leave the active list.',
                    okText: 'Archive',
                    okButtonProps: { danger: true },
                    onOk: async () => {
                      try {
                        await archiveLead(lead.id);
                        await load();
                      } catch (reason) {
                        setError(readApiError(reason, 'Unable to archive this lead.'));
                      }
                    },
                  });
                }}
              >
                Archive
              </Button>
            ) : null}
          </div>
        </div>
        <LeadProgress status={lead.status} events={history?.statusHistory ?? []} />
      </section>

      {error ? <Alert type="error" showIcon closable={{ onClose: () => setError(null) }} title={error} /> : null}
      {duplicateWarnings.length > 0 ? (
        <Alert
          type="warning"
          showIcon
          title="This may be a duplicate"
          description={
            <ul>
              {duplicateWarnings.map((warning) => (
                <li key={warning.id}>
                  <button type="button" className="link-button" onClick={() => navigate(`/bd/leads/${warning.id}`)}>
                    {warning.code}
                  </button>{' '}
                  · {warning.companyName}, {warning.projectName}
                  {warning.archived ? ' (archived)' : ''}
                </li>
              ))}
            </ul>
          }
        />
      ) : null}

      <div className="stat-grid stat-grid-4 lead-highlights">
        <Highlight
          tone="navy"
          icon={<WalletOutlined />}
          label="Expected value"
          value={lead.expectedValue ? formatInrWhole(lead.expectedValue) : 'Not added'}
          note={PROJECT_TYPE_LABELS[lead.projectType]}
        />
        <Highlight
          tone={overdue ? 'red' : 'gold'}
          icon={<CalendarOutlined />}
          label="Next follow-up"
          value={lead.nextFollowUpDate ? formatDisplayDate(lead.nextFollowUpDate) : finished ? 'None' : 'Not planned'}
          note={
            finished
              ? `Lead is ${LEAD_STATUS_LABELS[lead.status].toLowerCase()}`
              : lead.nextFollowUpDate
                ? overdue
                  ? `Overdue · ${dayLabel(lead.nextFollowUpDate)}`
                  : dayLabel(lead.nextFollowUpDate)
                : 'Set a date when you log a follow-up'
          }
        />
        <Highlight
          tone="green"
          icon={<FlagOutlined />}
          label="Expected closure"
          value={lead.expectedClosureDate ? formatDisplayDate(lead.expectedClosureDate) : 'Not added'}
          note={lead.expectedClosureDate && !finished ? dayLabel(lead.expectedClosureDate) : 'Planned decision date'}
        />
        <Highlight
          tone="blue"
          icon={<FileTextOutlined />}
          label="Lead received"
          value={formatDisplayDate(lead.leadDate)}
          note={`${dayLabel(lead.leadDate)} · ${LEAD_SOURCE_LABELS[lead.source]}`}
        />
      </div>

      <div className="detail-grid">
        <div className="lead-column">
          <Card title="Client contact">
            <div className="lead-contact">
              <div>
                <strong>{lead.contactPerson}</strong>
                <span>{[lead.designation, lead.companyName].filter(Boolean).join(' · ')}</span>
              </div>
              <div className="lead-contact-links">
                {phones.map((phone) => (
                  <a key={phone} href={`tel:${phone.replace(/[^\d+]/g, '')}`} aria-label={`Call ${phone}`}>
                    <PhoneOutlined />
                    {phone}
                  </a>
                ))}
                {lead.email ? (
                  <a href={`mailto:${lead.email}`} aria-label={`Email ${lead.email}`}>
                    <MailOutlined />
                    {lead.email}
                  </a>
                ) : null}
                {phones.length === 0 && !lead.email ? <span className="lead-empty">No phone or email added</span> : null}
              </div>
            </div>
          </Card>

          <Card title="Project and scope">
            <dl className="lead-facts">
              <Fact label="Project">{lead.projectName}</Fact>
              <Fact label="Site address">{lead.projectLocation}</Fact>
            </dl>
            <div className="lead-scopes">
              {(
                [
                  ['Interior', lead.interiorScope],
                  ['MEP', lead.mepScope],
                  ['HVAC', lead.hvacScope],
                ] as const
              ).map(([name, scope]) => (
                <div key={name} className={scope ? 'is-filled' : undefined}>
                  <strong>{name}</strong>
                  <p>{scope || <span className="lead-empty">Not added</span>}</p>
                </div>
              ))}
            </div>
            <dl className="lead-facts">
              <Fact label="Scope description" wide>
                {lead.scopeDescription}
              </Fact>
              <Fact label="Remarks" wide>
                {lead.remarks}
              </Fact>
            </dl>
          </Card>

          <LeadPipelinePanels
            lead={lead}
            logging={logging}
            onLoggingChange={setLogging}
            onChanged={() => {
              void load().catch((reason: unknown) => setError(readApiError(reason, 'Unable to refresh this lead.')));
            }}
          />
        </div>

        <div className="lead-column">
          {access.status && !archived ? (
            <Card title="Update status">
              <div className="lead-status-form">
                <label htmlFor="lead-status">New status</label>
                <Select
                  id="lead-status"
                  value={status}
                  onChange={setStatus}
                  options={LEAD_STATUSES.map((item) => ({
                    value: item,
                    label: item === lead.status ? `${LEAD_STATUS_LABELS[item]} (current)` : LEAD_STATUS_LABELS[item],
                  }))}
                />
                <label htmlFor="lead-status-remarks">Remarks (optional)</label>
                <Input.TextArea
                  id="lead-status-remarks"
                  rows={2}
                  placeholder="Why is the status changing?"
                  value={remarks}
                  maxLength={500}
                  onChange={(event) => setRemarks(event.target.value)}
                />
                <Button
                  type="primary"
                  block
                  loading={busy === 'status'}
                  disabled={status === lead.status}
                  onClick={() => {
                    void run(
                      'status',
                      async () => {
                        await updateLeadStatus(lead.id, status, remarks.trim() || null);
                        setRemarks('');
                      },
                      'Unable to change the status.',
                    );
                  }}
                >
                  {status === lead.status ? 'Choose a new status' : `Change to ${LEAD_STATUS_LABELS[status]}`}
                </Button>
              </div>
            </Card>
          ) : null}

          <Card title="Lead owner">
            <div className="client-cell">
              <span className="client-avatar" style={{ color: '#fff', background: 'var(--navy)' }} aria-hidden="true">
                {initialsOf(lead.owner.name)}
              </span>
              <span className="client-text">
                <strong>{lead.owner.name}</strong>
                <span>{lead.owner.email}</span>
              </span>
            </div>
            <p className="lead-created">
              Added {formatDateTime(lead.createdAt)} by {lead.createdBy.name}
            </p>
          </Card>

          <Card
            title={`Documents (${documents.length})`}
            extra={
              canEdit ? (
                <>
                  <Button size="small" icon={<UploadOutlined />} loading={busy === 'upload'} onClick={() => fileInput.current?.click()}>
                    Upload
                  </Button>
                  <input
                    ref={fileInput}
                    className="hidden"
                    type="file"
                    aria-label="Upload a document"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (file) {
                        void run('upload', () => uploadLeadDocument(lead.id, file), 'Unable to upload the document.');
                      }
                    }}
                  />
                </>
              ) : null
            }
          >
            {documents.length === 0 ? <span className="lead-empty">No documents yet. PDF, image, Word and Excel files can be added.</span> : null}
            <ul className="lead-documents">
              {documents.map((document) => (
                <li key={document.id}>
                  <FileTextOutlined />
                  <span className="client-text">
                    <strong title={document.fileName}>{document.fileName}</strong>
                    <span>
                      {Math.ceil(document.sizeBytes / 1024)} KB · {document.uploadedBy.name}
                    </span>
                  </span>
                  <Button
                    type="text"
                    icon={<DownloadOutlined />}
                    aria-label={`Download ${document.fileName}`}
                    onClick={() => {
                      void downloadLeadDocument(lead.id, document.id, document.fileName).catch((reason: unknown) => {
                        setError(readApiError(reason, 'Unable to download the document.'));
                      });
                    }}
                  />
                </li>
              ))}
            </ul>
          </Card>

          <Card title="History">
            <Tabs
              size="small"
              className="lead-history"
              items={[
                {
                  key: 'status',
                  label: 'Status changes',
                  children: (
                    <Timeline
                      items={(history?.statusHistory ?? []).map((event) => ({
                        content: (
                          <div>
                            <div className="font-semibold">
                              {event.fromStatus
                                ? `${LEAD_STATUS_LABELS[event.fromStatus]} → ${LEAD_STATUS_LABELS[event.toStatus]}`
                                : `Created as ${LEAD_STATUS_LABELS[event.toStatus]}`}
                            </div>
                            {event.remarks ? <div className="text-sm">{event.remarks}</div> : null}
                            <div className="text-xs text-slate-500">
                              {formatDateTime(event.changedAt)} · {event.changedBy.name}
                            </div>
                          </div>
                        ),
                      }))}
                    />
                  ),
                },
                {
                  key: 'activity',
                  label: 'All activity',
                  children: (
                    <Timeline
                      items={(history?.activity ?? []).map((event) => ({
                        content: (
                          <div>
                            <div className="text-sm">{event.summary}</div>
                            <div className="text-xs text-slate-500">
                              {formatDateTime(event.createdAt)}
                              {event.actor ? ` · ${event.actor.name}` : ''}
                            </div>
                          </div>
                        ),
                      }))}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
