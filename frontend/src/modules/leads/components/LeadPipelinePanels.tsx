import { MessageOutlined, PlusOutlined, SwapOutlined } from '@ant-design/icons';
import { FOLLOW_UP_METHOD_LABELS, type FollowUpView, type LeadView, type OpportunityView } from '@sipl/shared';
import { Button, Card, Empty, Timeline, Typography } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { StagePill } from '@/components/common/BdPills';
import { useBdAccess, useLeadAccess } from '@/modules/leads/access';
import { FollowUpModal } from '@/modules/leads/components/FollowUpModal';
import { formatDateTime, formatDisplayDate, formatInrWhole } from '@/modules/leads/format';
import { fetchLeadFollowUps } from '@/modules/leads/services/follow-up-api';
import { OpportunityFormModal } from '@/modules/opportunities/components/OpportunityFormModal';
import { fetchOpportunities } from '@/modules/opportunities/services/opportunity-api';

/** Follow-up history and opportunities for one lead, shown on the lead detail page. */
export function LeadPipelinePanels({
  lead,
  logging,
  onLoggingChange: setLogging,
  onChanged,
}: {
  lead: LeadView;
  /** The follow-up form is also opened from the page header, so the page holds this state. */
  logging: boolean;
  onLoggingChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const navigate = useNavigate();
  const leadAccess = useLeadAccess();
  const bd = useBdAccess();
  const [followUps, setFollowUps] = useState<FollowUpView[]>([]);
  const [opportunities, setOpportunities] = useState<OpportunityView[]>([]);
  const [converting, setConverting] = useState(false);
  const [reload, setReload] = useState(0);
  const archived = Boolean(lead.archivedAt);
  const canConvert = bd.opportunitiesManage && !archived && (lead.status === 'QUALIFIED' || lead.status === 'CONVERTED');

  useEffect(() => {
    void fetchLeadFollowUps(lead.id)
      .then((result) => {
        setFollowUps(result.followUps);
      })
      .catch(() => undefined);
    if (bd.opportunitiesRead) {
      void fetchOpportunities({ leadId: lead.id, pageSize: 100 })
        .then((result) => {
          setOpportunities(result.opportunities);
        })
        .catch(() => undefined);
    }
  }, [lead.id, bd.opportunitiesRead, reload]);

  const refresh = () => {
    setReload((value) => value + 1);
    onChanged();
  };

  return (
    <>
      <Card
        title="Follow-ups"
        extra={
          leadAccess.update && !archived ? (
            <Button
              icon={<MessageOutlined />}
              onClick={() => {
                setLogging(true);
              }}
            >
              Log follow-up
            </Button>
          ) : null
        }
      >
        {followUps.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No follow-ups logged yet." />
        ) : (
          <Timeline
            items={followUps.map((item) => ({
              content: (
                <div>
                  <div className="font-semibold">
                    {FOLLOW_UP_METHOD_LABELS[item.method]} · {formatDateTime(item.followUpAt)}
                    {item.opportunityCode ? <span className="ml-2 text-xs text-slate-500">{item.opportunityCode}</span> : null}
                  </div>
                  <div className="whitespace-pre-line">{item.summary}</div>
                  {item.nextAction ? <div className="text-sm">Next action: {item.nextAction}</div> : null}
                  <div className="text-sm text-slate-500">
                    {item.owner.name}
                    {item.nextFollowUpDate ? ` · next on ${formatDisplayDate(item.nextFollowUpDate)}` : ''}
                  </div>
                </div>
              ),
            }))}
          />
        )}
      </Card>

      {bd.opportunitiesRead ? (
        <Card
          title="Opportunities"
          extra={
            canConvert ? (
              <Button
                icon={lead.status === 'QUALIFIED' ? <SwapOutlined /> : <PlusOutlined />}
                onClick={() => {
                  setConverting(true);
                }}
              >
                {lead.status === 'QUALIFIED' ? 'Convert to opportunity' : 'Add opportunity'}
              </Button>
            ) : null
          }
        >
          {opportunities.length === 0 ? (
            <Typography.Text type="secondary">
              {lead.status === 'QUALIFIED' || lead.status === 'CONVERTED'
                ? 'No opportunity yet.'
                : 'Set the lead status to Qualified to convert it to an opportunity.'}
            </Typography.Text>
          ) : (
            <ul className="divide-y divide-slate-100">
              {opportunities.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="lead-code">
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/bd/opportunities/${item.id}`);
                      }}
                    >
                      {item.code}
                    </button>
                    <span className="lead-sub">{item.title}</span>
                  </span>
                  <span className="flex items-center gap-3">
                    <span className="money">{formatInrWhole(item.estimatedValue)}</span>
                    <StagePill stage={item.stage} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      <FollowUpModal
        open={logging}
        leadId={lead.id}
        leadCode={lead.code}
        opportunities={opportunities.filter((item) => item.stage !== 'WON' && item.stage !== 'LOST')}
        onClose={() => {
          setLogging(false);
        }}
        onSaved={() => {
          setLogging(false);
          refresh();
        }}
      />
      <OpportunityFormModal
        open={converting}
        lead={{ id: lead.id, code: lead.code, projectName: lead.projectName, expectedValue: lead.expectedValue, ownerId: lead.owner.id }}
        onClose={() => {
          setConverting(false);
        }}
        onSaved={(saved) => {
          setConverting(false);
          navigate(`/bd/opportunities/${saved.id}`);
        }}
      />
    </>
  );
}
