import { ArrowLeftOutlined, EditOutlined, FileAddOutlined, MessageOutlined } from '@ant-design/icons';
import {
  FOLLOW_UP_METHOD_LABELS,
  OPEN_OPPORTUNITY_STAGES,
  OPPORTUNITY_STAGE_LABELS,
  type OpportunityDetail,
  type OpportunityStage,
} from '@sipl/shared';
import { Button, Card, Descriptions, Empty, Form, Input, Modal, Select, Timeline, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle, StagePill, TenderStatusPill } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useBdAccess, useLeadAccess } from '@/modules/leads/access';
import { FollowUpModal } from '@/modules/leads/components/FollowUpModal';
import { formatDateTime, formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { OpportunityFormModal } from '@/modules/opportunities/components/OpportunityFormModal';
import { changeOpportunityStage, fetchOpportunity } from '@/modules/opportunities/services/opportunity-api';
import { activityText } from '@/modules/tenders/activity';
import { TenderFormModal } from '@/modules/tenders/components/TenderFormModal';

const text = (value: string | null) => (value && value.length > 0 ? value : '—');

export function OpportunityDetailPage() {
  const navigate = useNavigate();
  const { opportunityId = '' } = useParams();
  const bd = useBdAccess();
  const leadAccess = useLeadAccess();
  const [detail, setDetail] = useState<OpportunityDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [creatingTender, setCreatingTender] = useState(false);
  const [logging, setLogging] = useState(false);
  const [losing, setLosing] = useState(false);
  const [lossForm] = Form.useForm<{ lossReason: string; closureNotes: string }>();

  const load = () =>
    fetchOpportunity(opportunityId)
      .then((result) => {
        setDetail(result);
        setError(null);
      })
      .catch((reason: unknown) => {
        setError(readApiError(reason, 'Unable to open this opportunity.'));
      });

  useEffect(() => {
    void load();
  }, [opportunityId]);

  const opportunity = detail?.opportunity;
  const open = opportunity ? (OPEN_OPPORTUNITY_STAGES as readonly string[]).includes(opportunity.stage) : false;

  const moveStage = (stage: OpportunityStage) => {
    if (!opportunity) return;
    if (stage === 'LOST') {
      setLosing(true);
      return;
    }
    void changeOpportunityStage(opportunity.id, { stage, lossReason: null, closureNotes: null })
      .then(() => {
        void message.success(`Stage set to ${OPPORTUNITY_STAGE_LABELS[stage]}.`);
        return load();
      })
      .catch((reason: unknown) => {
        void message.error(readApiError(reason, 'Unable to change the stage.'));
      });
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {opportunity?.code ?? 'Opportunity'}
            {opportunity ? <StagePill stage={opportunity.stage} /> : null}
          </span>
        }
        subtitle={opportunity ? `${opportunity.title} · ${opportunity.lead?.companyName ?? ''}` : undefined}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/bd/opportunities')}>
              Opportunities
            </Button>
            {opportunity && open && bd.opportunitiesManage ? (
              <>
                <Select<OpportunityStage>
                  className="min-w-48"
                  value={opportunity.stage}
                  onChange={moveStage}
                  options={[
                    ...OPEN_OPPORTUNITY_STAGES.map((value) => ({ value, label: `Stage: ${OPPORTUNITY_STAGE_LABELS[value]}` })),
                    { value: 'LOST' as const, label: 'Mark as LOSS…' },
                  ]}
                />
                <Button icon={<EditOutlined />} onClick={() => setEditing(true)}>
                  Edit
                </Button>
              </>
            ) : null}
            {opportunity && open && bd.tendersManage ? (
              <Button type="primary" icon={<FileAddOutlined />} onClick={() => setCreatingTender(true)}>
                New tender
              </Button>
            ) : null}
          </>
        }
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {opportunity ? (
        <div className="detail-grid">
          <div className="space-y-4">
            <Card title="Opportunity">
              <Descriptions column={{ xs: 1, md: 2 }}>
                <Descriptions.Item label="Lead code">
                  {opportunity.lead ? (
                    <button type="button" className="link-button" onClick={() => navigate(`/bd/leads/${opportunity.lead?.id}`)}>
                      {opportunity.lead.code}
                    </button>
                  ) : (
                    '—'
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Client">{opportunity.lead?.companyName ?? '—'}</Descriptions.Item>
                <Descriptions.Item label="Contact">{opportunity.lead?.contactPerson ?? '—'}</Descriptions.Item>
                <Descriptions.Item label="Owner">{opportunity.owner.name}</Descriptions.Item>
                <Descriptions.Item label="Estimated value">{formatInrWhole(opportunity.estimatedValue)}</Descriptions.Item>
                <Descriptions.Item label="Probability">{opportunity.probability}%</Descriptions.Item>
                <Descriptions.Item label="Weighted value">{formatInrWhole(opportunity.weightedValue)}</Descriptions.Item>
                <Descriptions.Item label="Expected closure">{formatDisplayDate(opportunity.expectedClosureDate)}</Descriptions.Item>
                <Descriptions.Item label="Competition" span={2}>{text(opportunity.competition)}</Descriptions.Item>
                <Descriptions.Item label="Notes" span={2}>{text(opportunity.notes)}</Descriptions.Item>
                {opportunity.stage === 'LOST' || opportunity.stage === 'WON' ? (
                  <>
                    {opportunity.lossReason ? <Descriptions.Item label="Loss reason" span={2}>{opportunity.lossReason}</Descriptions.Item> : null}
                    <Descriptions.Item label="Closure notes" span={2}>{text(opportunity.closureNotes)}</Descriptions.Item>
                    <Descriptions.Item label="Closed">{opportunity.closedAt ? formatDateTime(opportunity.closedAt) : '—'}</Descriptions.Item>
                  </>
                ) : null}
              </Descriptions>
            </Card>

            <Card title="Tenders & quotations">
              {detail.tenders.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No tender yet. Create one to start quoting." />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {detail.tenders.map((tender) => (
                    <li key={tender.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <span className="lead-code">
                        <button type="button" onClick={() => navigate(`/bd/tenders/${tender.id}`)}>
                          {tender.code}
                        </button>
                        <span className="lead-sub">
                          {tender.title}
                          {tender.submissionDueDate ? ` · due ${formatDisplayDate(tender.submissionDueDate)}` : ''}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        {tender.latestQuotation ? (
                          <span className="text-sm">
                            {tender.latestQuotation.label} · <span className="money">{formatInrWhole(tender.latestQuotation.total)}</span>
                          </span>
                        ) : (
                          <span className="text-sm text-slate-400">No quotation</span>
                        )}
                        <TenderStatusPill status={tender.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="space-y-4">
            <Card
              title="Follow-ups"
              extra={
                leadAccess.update && open && opportunity.lead ? (
                  <Button size="small" icon={<MessageOutlined />} onClick={() => setLogging(true)}>
                    Log
                  </Button>
                ) : null
              }
            >
              {detail.followUps.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No follow-ups for this opportunity." />
              ) : (
                <Timeline
                  items={detail.followUps.map((item) => ({
                    content: (
                      <div>
                        <div className="font-semibold">
                          {FOLLOW_UP_METHOD_LABELS[item.method]} · {formatDateTime(item.followUpAt)}
                        </div>
                        <div className="whitespace-pre-line text-sm">{item.summary}</div>
                        <div className="text-xs text-slate-500">{item.owner.name}</div>
                      </div>
                    ),
                  }))}
                />
              )}
            </Card>
            <Card title="Activity">
              <Timeline
                items={detail.activity.map((entry) => ({
                  content: (
                    <div>
                      <div className="text-sm">{activityText(entry)}</div>
                      <div className="text-xs text-slate-500">
                        {formatDateTime(entry.createdAt)}
                        {entry.actorName ? ` · ${entry.actorName}` : ''}
                      </div>
                    </div>
                  ),
                }))}
              />
            </Card>
          </div>
        </div>
      ) : null}

      {opportunity ? (
        <>
          <OpportunityFormModal
            open={editing}
            opportunity={opportunity}
            onClose={() => setEditing(false)}
            onSaved={() => {
              setEditing(false);
              void load();
            }}
          />
          <TenderFormModal
            open={creatingTender}
            opportunity={{ id: opportunity.id, code: opportunity.code, title: opportunity.title, ownerId: opportunity.owner.id }}
            onClose={() => setCreatingTender(false)}
            onSaved={(saved) => {
              setCreatingTender(false);
              navigate(`/bd/tenders/${saved.id}`);
            }}
          />
          {opportunity.lead ? (
            <FollowUpModal
              open={logging}
              leadId={opportunity.lead.id}
              leadCode={opportunity.lead.code}
              opportunities={[{ id: opportunity.id, code: opportunity.code, title: opportunity.title }]}
              defaultOpportunityId={opportunity.id}
              onClose={() => setLogging(false)}
              onSaved={() => {
                setLogging(false);
                void load();
              }}
            />
          ) : null}
          <Modal
            open={losing}
            title={`Mark ${opportunity.code} as LOSS`}
            okText="Record LOSS"
            okButtonProps={{ danger: true }}
            destroyOnHidden
            onCancel={() => setLosing(false)}
            onOk={() => {
              void lossForm.validateFields().then(async (values) => {
                try {
                  await changeOpportunityStage(opportunity.id, { stage: 'LOST', ...values });
                  setLosing(false);
                  void message.success('Opportunity closed as LOSS.');
                  await load();
                } catch (reason) {
                  void message.error(readApiError(reason, 'Unable to record the loss.'));
                }
              });
            }}
          >
            <p className="mb-3 text-sm text-slate-600">Use this when the client drops the requirement before a tender outcome. A loss on a tender is recorded on the tender itself.</p>
            <Form form={lossForm} layout="vertical">
              <Form.Item name="lossReason" label="Loss reason" rules={[{ required: true, message: 'A loss reason is required.' }]}>
                <Input maxLength={500} />
              </Form.Item>
              <Form.Item name="closureNotes" label="Closure notes" rules={[{ required: true, message: 'Closure notes are required.' }]}>
                <Input.TextArea rows={3} maxLength={5000} />
              </Form.Item>
            </Form>
          </Modal>
        </>
      ) : null}
    </div>
  );
}
