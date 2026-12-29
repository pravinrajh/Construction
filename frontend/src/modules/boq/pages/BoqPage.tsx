import { ArrowLeftOutlined, CheckOutlined, DeleteOutlined, EditOutlined, PlusOutlined, RollbackOutlined, SendOutlined } from '@ant-design/icons';
import type { BoqLineView, BoqOverview, BoqVersionDetail } from '@sipl/shared';
import { Alert, Button, Card, Empty, Modal, Table, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PackageTag, PageTitle } from '@/components/common/BdPills';
import { BoqStatusPill } from '@/components/common/MasterPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { formatDateTime, formatDisplayDate, formatInr } from '@/modules/leads/format';
import { AddLineModal, EditLineModal, RevisionModal, StartBaselineModal } from '@/modules/boq/components/BoqDialogs';
import {
  addBoqLine,
  createBoqVersion,
  decideBoqVersion,
  fetchBoq,
  fetchBoqVersion,
  removeBoqLine,
  submitBoqVersion,
  updateBoqLine,
  updateBoqVersion,
} from '@/modules/boq/services/boq-api';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';

function Variance({ change }: { change: { value: string; percent: number | null } | null }) {
  if (!change) return <span className="text-slate-400">—</span>;
  const value = Number(change.value);
  if (value === 0) return <span className="text-slate-500">No change</span>;
  return (
    <span className={value > 0 ? 'font-semibold text-red-600' : 'font-semibold text-green-700'}>
      {value > 0 ? '+' : '−'}
      {formatInr(String(Math.abs(value)))}
      {change.percent !== null ? ` (${change.percent > 0 ? '+' : ''}${change.percent}%)` : ''}
    </span>
  );
}

function QtyDelta({ line }: { line: BoqLineView }) {
  if (line.isNew) return <span className="role-tag">New item</span>;
  if (!line.previous) return null;
  const delta = Number(line.quantity) - Number(line.previous.quantity);
  if (delta === 0 && line.previous.rate === line.rate) return <span className="text-xs text-slate-400">unchanged</span>;
  return (
    <span className="text-xs">
      was {Number(line.previous.quantity)} @ {formatInr(line.previous.rate)}
      {delta !== 0 ? <strong className={delta > 0 ? ' text-red-600' : ' text-green-700'}> {delta > 0 ? '+' : ''}{Math.round(delta * 1000) / 1000}</strong> : null}
    </span>
  );
}

type Prompt = { kind: 'approve' | 'sendBack' } | null;

export function BoqPage() {
  const navigate = useNavigate();
  const { projectId = '' } = useParams();
  const [overview, setOverview] = useState<BoqOverview | null>(null);
  const [detail, setDetail] = useState<BoqVersionDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [revising, setRevising] = useState<'new' | 'edit' | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingLine, setEditingLine] = useState<BoqLineView | null>(null);
  const [prompt, setPrompt] = useState<Prompt>(null);

  const loadOverview = (focus?: string) =>
    fetchBoq(projectId)
      .then((result) => {
        setOverview(result);
        setError(null);
        const next = focus ?? selectedId ?? result.openVersionId ?? result.currentVersionId ?? result.versions.at(-1)?.id ?? null;
        setSelectedId(next);
        return next;
      })
      .catch((reason: unknown) => {
        setError(readApiError(reason, 'Unable to open the BOQ.'));
        return null;
      });

  useEffect(() => {
    void loadOverview();
  }, [projectId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    void fetchBoqVersion(projectId, selectedId)
      .then(setDetail)
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this version.')));
  }, [projectId, selectedId]);

  /** Applies a mutation that returns the version, then refreshes the version list. */
  const apply = async (work: Promise<BoqVersionDetail>) => {
    const next = await work;
    setDetail(next);
    await loadOverview(next.version.id);
  };

  const version = detail?.version;
  const isRevision = (version?.versionNumber ?? 0) > 0;

  return (
    <div className="space-y-4">
      <PageTitle
        title={`Bill of quantities${overview ? ` · ${overview.project.code}` : ''}`}
        subtitle={overview ? `${overview.project.name} · contract ${formatInr(overview.project.contractValue)} before tax` : undefined}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate(`/projects/${projectId}`)}>
              Project
            </Button>
            {overview?.can.createBaseline ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setStarting(true)}>
                Start baseline
              </Button>
            ) : null}
            {overview?.can.createRevision ? (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setRevising('new')}>
                Raise revision
              </Button>
            ) : null}
          </>
        }
      />
      {error ? <Alert type="error" showIcon title={error} /> : null}

      {overview && overview.versions.length === 0 ? (
        <Card>
          <Empty
            description={
              overview.can.createBaseline
                ? 'No BOQ yet. Start the baseline, from the Final quotation or empty.'
                : 'No BOQ yet. The Project Manager prepares the baseline.'
            }
          />
        </Card>
      ) : null}

      {overview && overview.versions.length > 0 ? (
        <div className="version-tabs" role="tablist">
          {overview.versions.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === selectedId}
              className={item.id === selectedId ? 'is-on' : undefined}
              onClick={() => setSelectedId(item.id)}
            >
              <strong>{item.label}</strong>
              <span>{formatInr(item.totalValue)}</span>
              <small>{item.status === 'APPROVED' ? 'Current' : item.status === 'SUPERSEDED' ? 'Superseded' : item.status === 'DRAFT' ? 'Draft' : 'Awaiting approval'}</small>
            </button>
          ))}
        </div>
      ) : null}

      {detail && version ? (
        <>
          {version.status === 'DRAFT' && version.reviewRemarks ? (
            <Alert type="warning" showIcon title="Sent back by the Project Head" description={version.reviewRemarks} />
          ) : null}
          {detail.waitingForOtherApprover ? <Alert type="warning" showIcon title="You submitted this version, so it needs another approver." /> : null}
          {version.status === 'PENDING_APPROVAL' && !detail.waitingForOtherApprover ? (
            <Alert
              type="warning"
              showIcon
              title={`Waiting for Project Head approval${version.submittedBy ? ` · submitted by ${version.submittedBy.name}` : ''}`}
              description={detail.can.decide ? 'You are the approver.' : undefined}
            />
          ) : null}

          <Card
            title={
              <span className="flex flex-wrap items-center gap-3">
                {version.label}
                <BoqStatusPill status={version.status} />
              </span>
            }
            extra={
              <span className="flex flex-wrap gap-2">
                {detail.can.edit && isRevision ? (
                  <Button size="small" icon={<EditOutlined />} onClick={() => setRevising('edit')}>
                    Reason & date
                  </Button>
                ) : null}
                {detail.can.edit ? (
                  <Button size="small" icon={<PlusOutlined />} onClick={() => setAdding(true)}>
                    Add line
                  </Button>
                ) : null}
                {detail.can.submit ? (
                  <Button
                    size="small"
                    type="primary"
                    icon={<SendOutlined />}
                    onClick={() =>
                      Modal.confirm({
                        title: `Submit ${version.label} for Project Head approval?`,
                        content: `Total ${formatInr(version.totalValue)}. The version is locked while it waits.`,
                        okText: 'Submit',
                        onOk: () =>
                          apply(submitBoqVersion(projectId, version.id)).catch(
                            (reason: unknown) => void message.error(readApiError(reason, 'Unable to submit.')),
                          ),
                      })
                    }
                  >
                    Submit
                  </Button>
                ) : null}
                {detail.can.decide ? (
                  <>
                    <Button size="small" icon={<RollbackOutlined />} onClick={() => setPrompt({ kind: 'sendBack' })}>
                      Send back
                    </Button>
                    <Button size="small" type="primary" icon={<CheckOutlined />} onClick={() => setPrompt({ kind: 'approve' })}>
                      Approve
                    </Button>
                  </>
                ) : null}
              </span>
            }
          >
            <div className="project-overview mb-4">
              <div>
                <span>Total value</span>
                <strong className="money">{formatInr(version.totalValue)}</strong>
                <small>{detail.lines.length} lines</small>
              </div>
              <div>
                <span>vs {detail.comparedWith.previous?.label ?? 'previous'}</span>
                <strong>
                  <Variance change={detail.variance.fromPrevious} />
                </strong>
                <small>{version.reason ?? '—'}</small>
              </div>
              <div>
                <span>vs Baseline</span>
                <strong>
                  <Variance change={detail.variance.fromBaseline} />
                </strong>
                <small>
                  Effective {formatDisplayDate(version.effectiveDate)}
                  {version.approvedBy ? ` · approved by ${version.approvedBy.name} ${version.approvedAt ? formatDateTime(version.approvedAt) : ''}` : ''}
                </small>
              </div>
            </div>
            <div className="package-totals mb-4">
              {detail.packageTotals.map((row) => (
                <div key={row.package}>
                  <PackageTag value={row.package} />
                  <strong className="money">{formatInr(row.amount)}</strong>
                  <small>
                    {row.lineCount} line{row.lineCount === 1 ? '' : 's'}
                  </small>
                </div>
              ))}
            </div>
            <Table<BoqLineView>
              className="lead-table"
              size="small"
              rowKey="itemId"
              pagination={false}
              dataSource={detail.lines}
              scroll={{ x: isRevision ? 960 : 860 }}
              locale={{ emptyText: detail.can.edit ? 'No lines yet. Add the first line.' : 'No lines.' }}
              rowClassName={(row) => (row.isNew ? 'row-new' : row.changed ? 'row-changed' : '')}
              columns={[
                { title: 'Item', dataIndex: 'itemNo', width: 60 },
                { title: 'Package', key: 'package', width: 96, render: (_v, row) => <PackageTag value={row.package} /> },
                {
                  title: 'Material / description',
                  key: 'description',
                  render: (_v, row) => (
                    <span className="client-text">
                      <strong>
                        {row.material?.code} · {row.description}
                      </strong>
                      <span>{row.specification ?? ''}</span>
                      {row.material?.status === 'INACTIVE' ? <span className="text-xs text-amber-700">Material is now inactive</span> : null}
                    </span>
                  ),
                },
                { title: 'Unit', dataIndex: 'uom', width: 64 },
                { title: 'Qty', key: 'qty', width: 90, align: 'right', render: (_v, row) => Number(row.quantity).toLocaleString('en-IN') },
                { title: 'Rate', key: 'rate', width: 110, align: 'right', render: (_v, row) => formatInr(row.rate) },
                { title: 'Amount', key: 'amount', width: 130, align: 'right', render: (_v, row) => <span className="money">{formatInr(row.amount)}</span> },
                ...(isRevision ? [{ title: 'Change', key: 'delta', width: 190, render: (_v: unknown, row: BoqLineView) => <QtyDelta line={row} /> }] : []),
                ...(detail.can.edit
                  ? [
                      {
                        title: '',
                        key: 'actions',
                        width: 90,
                        render: (_v: unknown, row: BoqLineView) => (
                          <span className="row-actions">
                            <button type="button" className="row-action" aria-label={`Edit item ${row.itemNo}`} onClick={() => setEditingLine(row)}>
                              <EditOutlined />
                            </button>
                            {row.removable ? (
                              <button
                                type="button"
                                className="row-action"
                                aria-label={`Remove item ${row.itemNo}`}
                                onClick={() =>
                                  Modal.confirm({
                                    title: `Remove item ${row.itemNo}?`,
                                    okText: 'Remove',
                                    okButtonProps: { danger: true },
                                    onOk: () => apply(removeBoqLine(projectId, version.id, row.itemId)),
                                  })
                                }
                              >
                                <DeleteOutlined />
                              </button>
                            ) : null}
                          </span>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Card>
        </>
      ) : null}

      <StartBaselineModal
        open={starting}
        projectId={projectId}
        onClose={() => setStarting(false)}
        onSubmit={(lines) => apply(createBoqVersion(projectId, { reason: null, effectiveDate: null, lines }))}
      />
      <RevisionModal
        open={revising !== null}
        title={revising === 'new' ? 'Raise a BOQ revision' : `Edit ${version?.label ?? ''}`}
        initial={revising === 'edit' && version ? { reason: version.reason, effectiveDate: version.effectiveDate } : undefined}
        onClose={() => setRevising(null)}
        onSubmit={(input) =>
          revising === 'edit' && version
            ? apply(updateBoqVersion(projectId, version.id, input))
            : apply(createBoqVersion(projectId, { ...input, lines: [] }))
        }
      />
      {version ? (
        <>
          <AddLineModal open={adding} allowZero={isRevision} onClose={() => setAdding(false)} onSubmit={(input) => apply(addBoqLine(projectId, version.id, input))} />
          <EditLineModal
            open={editingLine !== null}
            line={editingLine ?? undefined}
            allowZero={isRevision}
            onClose={() => setEditingLine(null)}
            onSubmit={(input) => apply(updateBoqLine(projectId, version.id, editingLine?.itemId ?? '', input))}
          />
          <RemarksModal
            open={prompt !== null}
            title={prompt?.kind === 'approve' ? `Approve ${version.label}` : `Send ${version.label} back`}
            okText={prompt?.kind === 'approve' ? 'Approve' : 'Send back'}
            danger={prompt?.kind === 'sendBack'}
            required={prompt?.kind === 'sendBack'}
            label="Remarks"
            onClose={() => setPrompt(null)}
            onSubmit={(remarks) => apply(decideBoqVersion(projectId, version.id, { decision: prompt?.kind === 'approve' ? 'APPROVE' : 'SEND_BACK', remarks }))}
          />
        </>
      ) : null}
    </div>
  );
}
