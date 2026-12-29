import { ArrowLeftOutlined, CheckOutlined, CloseOutlined, EditOutlined, RollbackOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';
import type { IndentDetail, IndentLineView } from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Modal, Steps, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { IndentStatusPill, LineClassPill, VarianceFlagPill } from '@/components/common/IndentPills';
import { ReviewStatusPill } from '@/components/common/ProcurementPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr } from '@/modules/leads/format';
import { cancelIndent, decideIndent, fetchIndent, submitIndent } from '@/modules/indents/services/indent-api';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';

const qty = (value: string | null) => (value === null ? '—' : Number(value).toLocaleString('en-IN'));
type Prompt = { kind: 'APPROVE' | 'SEND_BACK' | 'REJECT' | 'CANCEL' } | null;
const STEP_STATUS: Record<string, 'wait' | 'process' | 'finish' | 'error'> = {
  WAITING: 'wait',
  PENDING: 'process',
  APPROVED: 'finish',
  SENT_BACK: 'error',
  REJECTED: 'error',
  CANCELLED: 'wait',
};

export function IndentDetailPage() {
  const navigate = useNavigate();
  const { indentId = '' } = useParams();
  const [detail, setDetail] = useState<IndentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);

  useEffect(() => {
    void fetchIndent(indentId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this indent.')));
  }, [indentId]);

  if (!detail) return error ? <Alert type="error" showIcon title={error} /> : null;
  const { indent, can } = detail;
  const apply = (next: Promise<IndentDetail>) => next.then(setDetail);
  const draft = indent.status === 'DRAFT';
  const route = draft ? detail.check.route.map((step) => ({ title: step.label, description: step.reason, status: 'wait' as const })) : [];
  const currentRound = detail.approvals.filter((step) => step.round === indent.round);
  const history = detail.approvals.filter((step) => step.round !== indent.round || indent.status !== 'PENDING_APPROVAL');

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {indent.code}
            <IndentStatusPill status={indent.status} />
            <VarianceFlagPill flag={indent.varianceFlag} />
            {indent.procurementStatus !== 'NONE' ? <ReviewStatusPill status={indent.procurementStatus} /> : null}
          </span>
        }
        subtitle={`${detail.project.code} · ${detail.project.name} · ${indent.purpose}`}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/indents')}>
              Indents
            </Button>
            {can.edit ? (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/indents/${indent.id}/edit`)}>
                Edit
              </Button>
            ) : null}
            {can.cancel ? (
              <Button danger icon={<StopOutlined />} onClick={() => setPrompt({ kind: 'CANCEL' })}>
                Cancel
              </Button>
            ) : null}
            {can.submit ? (
              <Button
                type="primary"
                icon={<SendOutlined />}
                onClick={() =>
                  Modal.confirm({
                    title: `Submit ${indent.code}?`,
                    content: `Route: ${detail.check.route.map((step) => step.label).join(' → ')}. Quantities are checked again against the BOQ at submission.`,
                    okText: 'Submit',
                    onOk: () => apply(submitIndent(indent.id)).catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to submit.'))),
                  })
                }
              >
                Submit for approval
              </Button>
            ) : null}
            {can.decide ? (
              <>
                <Button danger icon={<CloseOutlined />} onClick={() => setPrompt({ kind: 'REJECT' })}>
                  Reject
                </Button>
                <Button icon={<RollbackOutlined />} onClick={() => setPrompt({ kind: 'SEND_BACK' })}>
                  Send back
                </Button>
                <Button type="primary" icon={<CheckOutlined />} onClick={() => setPrompt({ kind: 'APPROVE' })}>
                  Approve
                </Button>
              </>
            ) : null}
          </>
        }
      />

      {detail.check.error ? <Alert type="error" showIcon title={detail.check.error} /> : null}
      {detail.check.warnings.map((warning) => (
        <Alert key={warning} type="warning" showIcon title={warning} />
      ))}
      {indent.varianceFlag === 'MAJOR' ? (
        <Alert
          type="error"
          showIcon
          title={`Major exception: overall material ${indent.projectVariancePct}% over the approved BOQ value`}
          description="Project Head approval is required and the MD and Director are notified."
        />
      ) : null}
      {indent.status === 'PENDING_APPROVAL' && detail.currentStage ? (
        <Alert
          type="info"
          showIcon
          title={`Waiting for ${detail.currentStage.label}`}
          description={can.decide ? 'You are the approver at this stage.' : detail.raisedByYouAndPending ? 'You raised this indent, so you cannot approve it.' : detail.currentStage.reason}
        />
      ) : null}
      {draft && indent.closingRemarks ? <Alert type="warning" showIcon title="Sent back" description={indent.closingRemarks} /> : null}
      {(indent.status === 'REJECTED' || indent.status === 'CANCELLED') && indent.closingRemarks ? (
        <Alert type="error" showIcon title={indent.status === 'REJECTED' ? 'Rejected' : 'Cancelled'} description={indent.closingRemarks} />
      ) : null}

      <div className="detail-grid">
        <div className="space-y-4">
          <Card title="Lines checked against the BOQ">
            <Table<IndentLineView>
              size="small"
              rowKey={(row) => `${row.boqItemId ?? row.material?.id}-${row.description}-${row.quantity}`}
              pagination={false}
              dataSource={detail.lines}
              className="pt-tight"
              scroll={{ x: 620 }}
              rowClassName={(row) => (row.classification === 'WITHIN_BOQ' ? '' : 'row-changed')}
              columns={[
                {
                  title: 'Item',
                  key: 'item',
                  render: (_v, row) => (
                    <span className="client-text">
                      <strong>
                        {row.itemNo ? `#${row.itemNo} ` : ''}
                        {row.material?.code} · {row.description}
                      </strong>
                      <span>{row.remarks ?? ''}</span>
                    </span>
                  ),
                },
                { title: 'Requested', key: 'qty', width: 85, align: 'right', render: (_v, row) => `${qty(row.quantity)} ${row.uom}` },
                { title: 'BOQ qty', key: 'boq', width: 60, align: 'right', render: (_v, row) => qty(row.boqQuantity) },
                { title: 'Already approved', key: 'prior', width: 80, align: 'right', render: (_v, row) => qty(row.priorQuantity) },
                {
                  title: 'Balance after',
                  key: 'after',
                  width: 70,
                  align: 'right',
                  render: (_v, row) => <span className={row.balanceAfter && Number(row.balanceAfter) < 0 ? 'font-semibold text-red-600' : ''}>{qty(row.balanceAfter)}</span>,
                },
                {
                  title: 'Check',
                  key: 'class',
                  width: 110,
                  render: (_v, row) => (
                    <span className="flex flex-col gap-1">
                      <LineClassPill value={row.classification} />
                      {row.classification === 'EXCESS_QUANTITY' ? (
                        <span className="text-xs text-amber-700">
                          +{qty(row.excessQuantity)} over · {row.excessPercent === null ? 'BOQ qty is 0' : `${row.excessPercent}%`}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
                { title: 'Value', key: 'amount', width: 115, align: 'right', render: (_v, row) => <span className="money">{formatInr(row.amount)}</span> },
              ]}
            />
            <div className="mt-3 flex flex-wrap justify-end gap-6 text-sm">
              <span>
                Estimated value <strong className="money">{formatInr(indent.estimatedValue)}</strong>
              </span>
              {detail.check.consumptionPct !== null ? <span>BOQ value used after this indent: {detail.check.consumptionPct}%</span> : null}
            </div>
          </Card>
        </div>

        <div className="space-y-4">
          <Card title="Request">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="Project">
                <button type="button" className="link-button" onClick={() => navigate(`/projects/${detail.project.id}`)}>
                  {detail.project.code}
                </button>
              </Descriptions.Item>
              <Descriptions.Item label="Required by">{formatDisplayDate(indent.requiredBy)}</Descriptions.Item>
              <Descriptions.Item label="Deliver to">{indent.deliveryLocation}</Descriptions.Item>
              <Descriptions.Item label="Raised by">{indent.raisedBy.name}</Descriptions.Item>
              <Descriptions.Item label="Rule">
                {detail.rules.threshold}% {detail.rules.basis === 'LINE' ? 'per BOQ line' : 'of project BOQ'} · major {detail.rules.major}%
              </Descriptions.Item>
            </Descriptions>
          </Card>
          <Card title={draft ? 'Approval route if submitted now' : `Approval route · round ${indent.round}`}>
            <Steps
              direction="vertical"
              size="small"
              current={draft ? -1 : (() => {
                const index = currentRound.findIndex((step) => step.status === 'PENDING');
                return index === -1 ? currentRound.length : index;
              })()}
              items={
                draft
                  ? route
                  : currentRound.map((step) => ({
                      title: `${step.label}${step.decidedBy ? ` · ${step.decidedBy.name}` : ''}`,
                      status: STEP_STATUS[step.status] ?? 'wait',
                      description: (
                        <span className="text-xs">
                          {step.reason}
                          {step.remarks ? <span className="block">“{step.remarks}”</span> : null}
                          {step.decidedAt ? <span className="block text-slate-500">{formatDateTime(step.decidedAt)}</span> : null}
                        </span>
                      ),
                    }))
              }
            />
          </Card>
          {history.length > 0 && indent.status === 'PENDING_APPROVAL' ? (
            <Card title="Earlier rounds">
              <ul className="space-y-1 text-sm">
                {history.map((step) => (
                  <li key={step.id}>
                    Round {step.round} · {step.label}: {step.status.toLowerCase().replace('_', ' ')}
                    {step.remarks ? ` — ${step.remarks}` : ''}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>

      <RemarksModal
        open={prompt !== null}
        title={
          prompt?.kind === 'APPROVE'
            ? `Approve ${indent.code} as ${detail.currentStage?.label ?? ''}`
            : prompt?.kind === 'SEND_BACK'
              ? `Send ${indent.code} back`
              : prompt?.kind === 'REJECT'
                ? `Reject ${indent.code}`
                : `Cancel ${indent.code}`
        }
        okText={prompt?.kind === 'APPROVE' ? 'Approve' : prompt?.kind === 'SEND_BACK' ? 'Send back' : prompt?.kind === 'REJECT' ? 'Reject' : 'Cancel indent'}
        danger={prompt?.kind !== 'APPROVE'}
        required={prompt?.kind !== 'APPROVE'}
        label={prompt?.kind === 'CANCEL' ? 'Reason' : 'Remarks'}
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (!prompt) return Promise.resolve();
          if (prompt.kind === 'CANCEL') return apply(cancelIndent(indent.id, remarks ?? ''));
          return apply(decideIndent(indent.id, { decision: prompt.kind, remarks }));
        }}
      />
    </div>
  );
}
