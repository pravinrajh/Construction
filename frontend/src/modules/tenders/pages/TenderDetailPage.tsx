import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  EditOutlined,
  FlagOutlined,
  PlusOutlined,
  SendOutlined,
  TrophyFilled,
} from '@ant-design/icons';
import {
  OPEN_TENDER_STATUSES,
  WORK_PACKAGE_LABELS,
  type QuotationLine,
  type ProjectForTender,
  type QuotationView,
  type TenderDetail,
} from '@sipl/shared';
import { Alert, Button, Card, Descriptions, Empty, Form, Input, Modal, Radio, Table, Timeline, message } from 'antd';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PackageTag, PageTitle, QuotationStatusPill, TenderStatusPill } from '@/components/common/BdPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useBdAccess, useProjectAccess } from '@/modules/leads/access';
import { ProjectFormModal } from '@/modules/projects/components/ProjectFormModal';
import { fetchProjectForTender } from '@/modules/projects/services/project-api';
import { formatDateTime, formatDisplayDate, formatInr } from '@/modules/leads/format';
import { activityText } from '@/modules/tenders/activity';
import { QuotationEditorModal } from '@/modules/tenders/components/QuotationEditorModal';
import { TenderFormModal } from '@/modules/tenders/components/TenderFormModal';
import { fetchTender, recordTenderOutcome, submitQuotation } from '@/modules/tenders/services/tender-api';

const text = (value: string | null) => (value && value.length > 0 ? value : '—');

function Delta({ value }: { value: string }) {
  const amount = Number(value);
  if (amount === 0) return <span className="text-slate-500">No change</span>;
  return (
    <span className={amount < 0 ? 'text-green-700' : 'text-red-600'}>
      {amount > 0 ? '+' : '−'}
      {formatInr(String(Math.abs(amount)))}
    </span>
  );
}

export function TenderDetailPage() {
  const navigate = useNavigate();
  const { tenderId = '' } = useParams();
  const bd = useBdAccess();
  const projectAccess = useProjectAccess();
  const [linked, setLinked] = useState<ProjectForTender['project']>(null);
  const [creatingProject, setCreatingProject] = useState(false);
  const [detail, setDetail] = useState<TenderDetail | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editingTender, setEditingTender] = useState(false);
  const [editor, setEditor] = useState<{ draft?: QuotationView | undefined } | null>(null);
  const [outcomeOpen, setOutcomeOpen] = useState(false);
  const [outcomeForm] = Form.useForm<{ outcome: 'WIN' | 'LOSS'; lossReason?: string; closureNotes: string }>();
  const outcomeChoice = Form.useWatch('outcome', outcomeForm);

  const load = (focus?: string) =>
    fetchTender(tenderId)
      .then((result) => {
        setDetail(result);
        if (result.tender.status === 'WON') {
          void fetchProjectForTender(tenderId)
            .then((link) => setLinked(link.project))
            .catch(() => setLinked(null));
        }
        setError(null);
        setSelectedId((current) => focus ?? current ?? result.quotations.at(-1)?.id ?? null);
      })
      .catch((reason: unknown) => setError(readApiError(reason, 'Unable to open this tender.')));

  useEffect(() => {
    setSelectedId(null);
    void load();
  }, [tenderId]);

  const tender = detail?.tender;
  const quotations = detail?.quotations ?? [];
  const selected = quotations.find((item) => item.id === selectedId) ?? quotations.at(-1);
  const latest = quotations.at(-1);
  const open = tender ? (OPEN_TENDER_STATUSES as readonly string[]).includes(tender.status) : false;
  const draft = quotations.find((item) => item.status === 'DRAFT');
  const finalSubmitted = quotations.find((item) => item.isFinal && item.status === 'SUBMITTED');
  const canAddVersion = open && bd.tendersManage && !draft && !quotations.some((item) => item.isFinal);

  const submit = (quotation: QuotationView) => {
    Modal.confirm({
      title: `Submit ${quotation.label} to the client?`,
      content: `Total ${formatInr(quotation.total)}. A submitted version is locked. Later changes need a new version.`,
      okText: 'Submit',
      onOk: async () => {
        try {
          await submitQuotation(tenderId, quotation.id);
          void message.success(`${quotation.label} submitted.`);
          await load(quotation.id);
        } catch (reason) {
          void message.error(readApiError(reason, 'Unable to submit.'));
        }
      },
    });
  };

  return (
    <div className="space-y-4">
      <PageTitle
        title={
          <span className="flex flex-wrap items-center gap-3">
            {tender?.code ?? 'Tender'}
            {tender ? <TenderStatusPill status={tender.status} /> : null}
          </span>
        }
        subtitle={tender ? `${tender.title} · ${tender.lead?.companyName ?? ''}` : undefined}
        actions={
          <>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/bd/tenders')}>
              Tenders
            </Button>
            {tender && open && bd.tendersManage ? (
              <Button icon={<EditOutlined />} onClick={() => setEditingTender(true)}>
                Edit tender
              </Button>
            ) : null}
            {tender && open && bd.tendersOutcome ? (
              <Button
                type="primary"
                icon={<FlagOutlined />}
                onClick={() => {
                  outcomeForm.setFieldsValue({ outcome: finalSubmitted ? 'WIN' : 'LOSS' });
                  setOutcomeOpen(true);
                }}
              >
                Record WIN / LOSS
              </Button>
            ) : null}
          </>
        }
      />
      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      {tender?.status === 'WON' ? (
        <Alert
          type="success"
          showIcon
          icon={<TrophyFilled />}
          title={`WIN recorded ${tender.outcomeAt ? formatDateTime(tender.outcomeAt) : ''}${tender.outcomeBy ? ` by ${tender.outcomeBy.name}` : ''}`}
          description={
            <>
              {tender.closureNotes}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {linked ? (
                  linked.canOpen && linked.id ? (
                    <Button size="small" type="primary" onClick={() => navigate(`/projects/${linked.id}`)}>
                      Open project {linked.code}
                    </Button>
                  ) : (
                    <span className="text-sm">Project {linked.code} has been created.</span>
                  )
                ) : projectAccess.manage && finalSubmitted ? (
                  <Button size="small" type="primary" onClick={() => setCreatingProject(true)}>
                    Create project
                  </Button>
                ) : (
                  <span className="text-sm">Ready for project creation by a project administrator.</span>
                )}
              </div>
            </>
          }
        />
      ) : null}
      {tender?.status === 'LOST' ? (
        <Alert
          type="error"
          showIcon
          title={`LOSS: ${tender.lossReason ?? ''}`}
          description={`${tender.closureNotes ?? ''}${tender.outcomeBy ? ` · ${tender.outcomeBy.name}, ${formatDateTime(tender.outcomeAt ?? '')}` : ''}`}
        />
      ) : null}

      {tender ? (
        <div className="detail-grid">
          <div className="space-y-4">
            <Card
              title="Quotations"
              extra={
                canAddVersion ? (
                  <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditor({})}>
                    {latest ? 'New version' : 'Create Q1'}
                  </Button>
                ) : null
              }
            >
              {quotations.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No quotation yet. Create Q1 with Interior, MEP and HVAC lines." />
              ) : (
                <>
                  <div className="version-tabs" role="tablist">
                    {quotations.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        role="tab"
                        aria-selected={selected?.id === item.id}
                        className={selected?.id === item.id ? 'is-on' : undefined}
                        onClick={() => setSelectedId(item.id)}
                      >
                        <strong>{item.label}</strong>
                        <span>{formatInr(item.total)}</span>
                        <small>{item.status === 'DRAFT' ? 'Draft' : 'Submitted'}</small>
                      </button>
                    ))}
                  </div>

                  {selected ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm text-slate-600">
                          {formatDisplayDate(selected.quotationDate)} · by {selected.author.name}
                          {selected.submittedAt ? ` · submitted ${formatDateTime(selected.submittedAt)}` : ''}
                        </div>
                        <div className="flex gap-2">
                          <QuotationStatusPill status={selected.status} />
                          {selected.status === 'DRAFT' && open && bd.tendersManage ? (
                            <>
                              <Button size="small" icon={<EditOutlined />} onClick={() => setEditor({ draft: selected })}>
                                Edit
                              </Button>
                              <Button size="small" type="primary" icon={<SendOutlined />} onClick={() => submit(selected)}>
                                Submit
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </div>
                      {selected.changeSummary || selected.changeFromPrevious ? (
                        <div className="change-note">
                          {selected.changeFromPrevious ? (
                            <span>
                              vs {selected.changeFromPrevious.previousLabel}: <Delta value={selected.changeFromPrevious.totalDelta} />
                            </span>
                          ) : null}
                          {selected.changeSummary ? <span>{selected.changeSummary}</span> : null}
                        </div>
                      ) : null}

                      <div className="package-totals">
                        {selected.packageTotals.map((row) => (
                          <div key={row.package}>
                            <PackageTag value={row.package} />
                            <strong className="money">{formatInr(row.amount)}</strong>
                            <small>
                              {row.lineCount} line{row.lineCount === 1 ? '' : 's'}
                            </small>
                          </div>
                        ))}
                        <div className="is-total">
                          <span>Total incl. {Number(selected.taxPercent)}% tax</span>
                          <strong className="money">{formatInr(selected.total)}</strong>
                          <small>Subtotal {formatInr(selected.subtotal)} · Tax {formatInr(selected.taxAmount)}</small>
                        </div>
                      </div>

                      <Table<QuotationLine>
                        className="lead-table"
                        size="small"
                        rowKey="id"
                        dataSource={selected.lines}
                        pagination={false}
                        scroll={{ x: 600 }}
                        columns={[
                          { title: '#', dataIndex: 'sortOrder', width: 40 },
                          { title: 'Package', key: 'package', width: 96, render: (_v, row) => <PackageTag value={row.package} /> },
                          {
                            title: 'Description',
                            key: 'description',
                            render: (_v, row) => (
                              <span>
                                {row.description}
                                {row.assumptions ? <span className="block text-xs text-slate-500">{row.assumptions}</span> : null}
                              </span>
                            ),
                          },
                          { title: 'UOM', dataIndex: 'uom', width: 60 },
                          { title: 'Qty', key: 'qty', width: 70, align: 'right', render: (_v, row) => Number(row.quantity).toLocaleString('en-IN') },
                          { title: 'Rate', key: 'rate', width: 110, align: 'right', render: (_v, row) => formatInr(row.rate) },
                          { title: 'Amount', key: 'amount', width: 120, align: 'right', render: (_v, row) => <span className="money">{formatInr(row.amount)}</span> },
                        ]}
                      />
                    </div>
                  ) : null}
                </>
              )}
            </Card>

            {quotations.length > 1 ? (
              <Card title="Revision history">
                <Table<QuotationView>
                  size="small"
                  rowKey="id"
                  pagination={false}
                  dataSource={quotations}
                  columns={[
                    { title: 'Version', key: 'label', render: (_v, row) => <strong>{row.label}</strong> },
                    { title: 'Date', key: 'date', render: (_v, row) => formatDisplayDate(row.quotationDate) },
                    { title: 'Author', key: 'author', render: (_v, row) => row.author.name },
                    ...(['INTERIOR', 'MEP', 'HVAC'] as const)
                      .filter((pkg) => tender.packages.includes(pkg))
                      .map((pkg) => ({
                        title: WORK_PACKAGE_LABELS[pkg],
                        key: pkg,
                        align: 'right' as const,
                        render: (_v: unknown, row: QuotationView) => formatInr(row.packageTotals.find((item) => item.package === pkg)?.amount ?? '0'),
                      })),
                    { title: 'Total', key: 'total', align: 'right', render: (_v, row) => <span className="money">{formatInr(row.total)}</span> },
                    { title: 'Change', key: 'delta', align: 'right', render: (_v, row) => (row.changeFromPrevious ? <Delta value={row.changeFromPrevious.totalDelta} /> : '—') },
                    { title: 'Status', key: 'status', render: (_v, row) => <QuotationStatusPill status={row.status} /> },
                  ]}
                />
              </Card>
            ) : null}
          </div>

          <div className="space-y-4">
            <Card title="Tender">
              <Descriptions column={1} size="small">
                <Descriptions.Item label="Lead code">
                  {tender.lead ? (
                    <button type="button" className="link-button" onClick={() => navigate(`/bd/leads/${tender.lead?.id}`)}>
                      {tender.lead.code}
                    </button>
                  ) : (
                    '—'
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Opportunity">
                  {tender.opportunity ? (
                    <button type="button" className="link-button" onClick={() => navigate(`/bd/opportunities/${tender.opportunity?.id}`)}>
                      {tender.opportunity.code}
                    </button>
                  ) : (
                    '—'
                  )}
                </Descriptions.Item>
                <Descriptions.Item label="Packages">
                  <span className="flex flex-wrap gap-1">
                    {tender.packages.map((item) => (
                      <PackageTag key={item} value={item} />
                    ))}
                  </span>
                </Descriptions.Item>
                <Descriptions.Item label="Client reference">{text(tender.clientReference)}</Descriptions.Item>
                <Descriptions.Item label="Received">{formatDisplayDate(tender.receivedDate)}</Descriptions.Item>
                <Descriptions.Item label="Submission due">{formatDisplayDate(tender.submissionDueDate)}</Descriptions.Item>
                <Descriptions.Item label="Validity">{tender.validityDays ? `${tender.validityDays} days` : '—'}</Descriptions.Item>
                <Descriptions.Item label="Taxes">{text(tender.taxNotes)}</Descriptions.Item>
                <Descriptions.Item label="Exclusions">{text(tender.exclusions)}</Descriptions.Item>
                <Descriptions.Item label="Clarifications">{text(tender.clarifications)}</Descriptions.Item>
                <Descriptions.Item label="Negotiation">{text(tender.negotiationNotes)}</Descriptions.Item>
                <Descriptions.Item label="Owner">{tender.owner.name}</Descriptions.Item>
              </Descriptions>
            </Card>
            <Card title="Activity">
              <Timeline
                items={(detail?.activity ?? []).map((entry) => ({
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

      {tender ? (
        <>
          {finalSubmitted ? (
            <ProjectFormModal
              open={creatingProject}
              seed={{
                tenderId: tender.id,
                tenderCode: tender.code,
                title: tender.title,
                clientName: tender.lead?.companyName ?? tender.title,
                contactPerson: tender.lead?.contactPerson ?? null,
                finalLabel: finalSubmitted.label,
                finalSubtotal: finalSubmitted.subtotal,
              }}
              onClose={() => setCreatingProject(false)}
              onSaved={(projectId) => {
                setCreatingProject(false);
                navigate(`/projects/${projectId}`);
              }}
            />
          ) : null}
          <TenderFormModal
            open={editingTender}
            tender={tender}
            onClose={() => setEditingTender(false)}
            onSaved={() => {
              setEditingTender(false);
              void load();
            }}
          />
          <QuotationEditorModal
            open={editor !== null}
            tenderId={tender.id}
            packages={tender.packages}
            draft={editor?.draft}
            basis={latest}
            nextLabel={`Q${(latest?.versionNumber ?? 0) + 1}`}
            onClose={() => setEditor(null)}
            onSaved={(saved) => {
              setEditor(null);
              void load(saved.id);
            }}
          />
          <Modal
            open={outcomeOpen}
            title={`Record client outcome · ${tender.code}`}
            okText="Record outcome"
            destroyOnHidden
            onCancel={() => setOutcomeOpen(false)}
            onOk={() => {
              void outcomeForm.validateFields().then(async (values) => {
                try {
                  const result = await recordTenderOutcome(tender.id, {
                    outcome: values.outcome,
                    lossReason: values.outcome === 'LOSS' ? (values.lossReason ?? null) : null,
                    closureNotes: values.closureNotes,
                  });
                  setOutcomeOpen(false);
                  void message.success(result.eligibleForProject ? 'WIN recorded.' : 'LOSS recorded.');
                  await load();
                } catch (reason) {
                  void message.error(readApiError(reason, 'Unable to record the outcome.'));
                }
              });
            }}
          >
            <Form form={outcomeForm} layout="vertical">
              <Form.Item name="outcome" label="Outcome" rules={[{ required: true }]}>
                <Radio.Group
                  optionType="button"
                  buttonStyle="solid"
                  options={[
                    { value: 'WIN', label: 'WIN' },
                    { value: 'LOSS', label: 'LOSS' },
                  ]}
                />
              </Form.Item>
              {outcomeChoice === 'WIN' ? (
                finalSubmitted ? (
                  <Alert
                    className="mb-3"
                    type="success"
                    icon={<CheckCircleOutlined />}
                    showIcon
                    message={`WIN on Final ${formatInr(finalSubmitted.total)}. The opportunity value becomes ${formatInr(finalSubmitted.subtotal)} before tax.`}
                  />
                ) : (
                  <Alert className="mb-3" type="warning" showIcon title="Submit a Final quotation before recording WIN." />
                )
              ) : null}
              {outcomeChoice === 'LOSS' ? (
                <Form.Item name="lossReason" label="Loss reason" rules={[{ required: true, message: 'A loss reason is required.' }]}>
                  <Input maxLength={500} placeholder="e.g. Price higher than L1 by 8%" />
                </Form.Item>
              ) : null}
              <Form.Item name="closureNotes" label="Closure notes" rules={[{ required: true, min: 3, message: 'Closure notes are required.' }]}>
                <Input.TextArea rows={3} maxLength={5000} />
              </Form.Item>
            </Form>
          </Modal>
        </>
      ) : null}
    </div>
  );
}
