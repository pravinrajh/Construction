import { AuditOutlined, FileSearchOutlined, InboxOutlined, PlusOutlined, ShoppingCartOutlined, SnippetsOutlined } from '@ant-design/icons';
import {
  PO_STATUS_LABELS,
  PO_STATUSES,
  RFQ_STATUS_LABELS,
  RFQ_STATUSES,
  type OpenLine,
  type PoApprovalItem,
  type PoListItem,
  type PoStatus,
  type ProcurementSummary,
  type ReviewItem,
  type RfqListItem,
  type RfqStatus,
  type VendorView,
} from '@sipl/shared';
import { Alert, Button, Form, Input, Modal, Select, Table, Tabs, message } from 'antd';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { PageTitle } from '@/components/common/BdPills';
import { VarianceFlagPill } from '@/components/common/IndentPills';
import { PoStatusPill, RfqStatusPill } from '@/components/common/ProcurementPills';
import { readApiError } from '@/modules/auth/services/auth-api';
import { useProcurementAccess } from '@/modules/leads/access';
import { addDaysIso, formatDateTime, formatDisplayDate, formatInrWhole, todayIso } from '@/modules/leads/format';
import { fetchVendors } from '@/modules/materials/services/master-api';
import { RemarksModal } from '@/modules/projects/components/ProjectDialogs';
import {
  createRfq,
  fetchOpenLines,
  fetchPoQueue,
  fetchProcurementSummary,
  fetchPurchaseOrders,
  fetchReviewQueue,
  fetchRfqs,
  reviewIndent,
} from '@/modules/procurement/services/procurement-api';

const qty = (value: string) => Number(value).toLocaleString('en-IN');
type TabKey = 'review' | 'lines';
type ReviewPrompt = { item: ReviewItem; decision: 'SEND_BACK' | 'REJECT' } | null;

/** Indents waiting for purchase, and the lines still to buy. */
export function ProcurementPage() {
  const navigate = useNavigate();
  const access = useProcurementAccess();
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab');
  const tab: TabKey = asked === 'lines' ? 'lines' : 'review';
  const [summary, setSummary] = useState<ProcurementSummary | null>(null);
  const [version, setVersion] = useState(0);
  const refresh = () => setVersion((value) => value + 1);

  useEffect(() => {
    void fetchProcurementSummary()
      .then(setSummary)
      .catch(() => undefined);
  }, [version]);

  // Links saved before these lists had their own pages.
  if (asked === 'rfqs') return <Navigate to="/procurement/rfqs" replace />;
  if (asked === 'pos') return <Navigate to="/procurement/purchase-orders" replace />;

  const pos = summary?.purchaseOrders ?? {};
  const cards: { to: string; label: string; value: number; caption: string; tone: string; icon: ReactNode }[] = [
    { to: '/procurement', label: 'Indents to review', value: summary?.reviewPending ?? 0, caption: 'Approved, waiting for purchase', tone: 'gold', icon: <InboxOutlined /> },
    { to: '/procurement/rfqs', label: 'Open RFQs', value: summary?.rfqs.ISSUED ?? 0, caption: 'Collecting vendor quotes', tone: 'blue', icon: <FileSearchOutlined /> },
    { to: '/procurement/purchase-orders', label: 'POs in approval', value: pos.PENDING_APPROVAL ?? 0, caption: `${pos.APPROVED ?? 0} approved, not released`, tone: 'green', icon: <ShoppingCartOutlined /> },
    { to: '/procurement/purchase-orders', label: 'Awaiting my approval', value: summary?.awaitingMyApproval ?? 0, caption: 'Purchase orders for you', tone: 'navy', icon: <AuditOutlined /> },
  ];

  return (
    <div className="space-y-4">
      <PageTitle title="Indents to buy" subtitle="Accept approved indents, then raise an RFQ or a purchase order for their lines." />
      <div className="stat-grid stat-grid-4">
        {cards.map((card) => (
          <button key={card.label} type="button" className={`stat-card tone-${card.tone}`} onClick={() => navigate(card.to)}>
            <span className="stat-icon">{card.icon}</span>
            <span className="stat-body">
              <span className="stat-label">{card.label}</span>
              <span className="stat-value">{summary ? card.value : '–'}</span>
              <span className="stat-meta">{card.caption}</span>
            </span>
          </button>
        ))}
      </div>
      <section className="table-card">
        <Tabs
          className="px-4"
          activeKey={tab}
          onChange={(key) => setParams({ tab: key })}
          items={[
            { key: 'review', label: `Review${summary?.reviewPending ? ` (${summary.reviewPending})` : ''}`, children: <ReviewTab manage={access.manage} version={version} onChanged={refresh} /> },
            { key: 'lines', label: 'To buy', children: <OpenLinesTab manage={access.manage} version={version} onChanged={refresh} /> },
          ]}
        />
      </section>
    </div>
  );
}

/** Every request for quotation. */
export function RfqListPage() {
  const navigate = useNavigate();
  const access = useProcurementAccess();
  return (
    <div className="space-y-4">
      <PageTitle
        title="RFQ"
        subtitle="Ask approved vendors for quotes, compare them and award."
        actions={
          access.manage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/procurement?tab=lines')}>
              Raise RFQ
            </Button>
          ) : null
        }
      />
      <section className="table-card">
        <RfqsTab version={0} />
      </section>
    </div>
  );
}

/** Every purchase order, with the ones waiting for this user on top. */
export function PoListPage() {
  const navigate = useNavigate();
  const access = useProcurementAccess();
  const [queue, setQueue] = useState<PoApprovalItem[]>([]);
  const [rules, setRules] = useState<ProcurementSummary['rules'] | null>(null);
  useEffect(() => {
    void fetchPoQueue()
      .then(setQueue)
      .catch(() => undefined);
    void fetchProcurementSummary()
      .then((summary) => setRules(summary.rules))
      .catch(() => undefined);
  }, []);
  return (
    <div className="space-y-4">
      <PageTitle
        title="Purchase orders"
        subtitle={
          rules
            ? `The Director also approves above ${formatInrWhole(String(rules.approverLimit))}, and the MD above ${formatInrWhole(String(rules.mdLimit))}.`
            : 'Draft, approve and release orders to vendors.'
        }
        actions={
          access.manage ? (
            <>
              <Button icon={<SnippetsOutlined />} onClick={() => navigate('/procurement/po-templates')}>
                Templates
              </Button>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/procurement/purchase-orders/new')}>
                Create purchase order
              </Button>
            </>
          ) : null
        }
      />
      {queue.length > 0 ? (
        <section className="panel approval-panel">
          <header className="panel-head">
            <AuditOutlined className="panel-head-icon" />
            <div>
              <h2>Purchase orders awaiting your approval</h2>
              <small>Stages you can decide</small>
            </div>
          </header>
          <ul>
            {queue.map((item) => (
              <li key={item.id}>
                <span className="client-text">
                  <strong>
                    {item.displayCode} · {item.vendor?.name} · {formatInrWhole(item.total)}
                  </strong>
                  <span>
                    {item.project?.code} · {item.reason} · since {formatDateTime(item.waitingSince)}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <span className="role-tag">{item.stageLabel}</span>
                  <Button size="small" type="primary" onClick={() => navigate(`/procurement/purchase-orders/${item.id}`)}>
                    Review
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="table-card">
        <PosTab version={0} />
      </section>
    </div>
  );
}

function ReviewTab({ manage, version, onChanged }: { manage: boolean; version: number; onChanged: () => void }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [prompt, setPrompt] = useState<ReviewPrompt>(null);

  useEffect(() => {
    setLoading(true);
    void fetchReviewQueue('PENDING')
      .then(setRows)
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [version]);

  const accept = (item: ReviewItem) =>
    reviewIndent(item.id, { decision: 'ACCEPT', remarks: null })
      .then(() => {
        void message.success(`${item.code} accepted. Its lines are now in "To buy".`);
        onChanged();
      })
      .catch((reason: unknown) => void message.error(readApiError(reason, 'Unable to accept.')));

  return (
    <>
      <p className="pb-3 text-sm text-slate-600">Approved indents wait here for the purchase team. Accept to start buying, or send back to the project team with a reason.</p>
      <Table<ReviewItem>
        rowKey="id"
        className="lead-table"
        loading={loading}
        dataSource={rows}
        pagination={false}
        scroll={{ x: 1000 }}
        locale={{ emptyText: 'No approved indents are waiting for review.' }}
        columns={[
          {
            title: 'Indent',
            key: 'code',
            width: 190,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button" onClick={() => navigate(`/indents/${row.id}`)}>
                  {row.code}
                </button>
                <span className="lead-sub">{row.project?.code}</span>
              </span>
            ),
          },
          { title: 'Purpose', dataIndex: 'purpose', key: 'purpose', ellipsis: true },
          { title: 'Lines', dataIndex: 'lineCount', key: 'lines', width: 70, align: 'right' },
          { title: 'Value', key: 'value', width: 120, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.estimatedValue)}</span> },
          { title: 'Check', key: 'flag', width: 150, render: (_v, row) => <VarianceFlagPill flag={row.varianceFlag} /> },
          { title: 'Needed by', key: 'by', width: 120, render: (_v, row) => formatDisplayDate(row.requiredBy) },
          {
            title: '',
            key: 'actions',
            width: 250,
            render: (_v, row) =>
              manage ? (
                <span className="flex gap-2">
                  <Button size="small" type="primary" onClick={() => void accept(row)}>
                    Accept
                  </Button>
                  <Button size="small" onClick={() => setPrompt({ item: row, decision: 'SEND_BACK' })}>
                    Send back
                  </Button>
                  <Button size="small" danger onClick={() => setPrompt({ item: row, decision: 'REJECT' })}>
                    Reject
                  </Button>
                </span>
              ) : null,
          },
        ]}
      />
      <RemarksModal
        open={prompt !== null}
        title={prompt ? `${prompt.decision === 'SEND_BACK' ? 'Send back' : 'Reject'} ${prompt.item.code}` : ''}
        okText={prompt?.decision === 'SEND_BACK' ? 'Send back' : 'Reject'}
        danger
        required
        label="Reason"
        onClose={() => setPrompt(null)}
        onSubmit={(remarks) => {
          if (!prompt) return Promise.resolve();
          return reviewIndent(prompt.item.id, { decision: prompt.decision, remarks }).then(onChanged);
        }}
      />
    </>
  );
}

function OpenLinesTab({ manage, version, onChanged }: { manage: boolean; version: number; onChanged: () => void }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<OpenLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setLoading(true);
    void fetchOpenLines()
      .then((lines) => {
        setRows(lines);
        setSelected([]);
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [version]);

  const chosen = rows.filter((row) => selected.includes(row.indentLineId));
  const projectIds = [...new Set(chosen.map((row) => row.project?.id))];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        <p className="text-sm text-slate-600">Lines of accepted indents with quantity still to order. Pick lines of one project, then raise an RFQ or go straight to a purchase order.</p>
        {manage ? (
          <span className="flex flex-wrap gap-2">
            <Button disabled={chosen.length === 0 || projectIds.length > 1} onClick={() => navigate('/procurement/purchase-orders/new', { state: { lineIds: selected } })}>
              Create PO
            </Button>
            <Button type="primary" disabled={chosen.length === 0 || projectIds.length > 1} onClick={() => setOpen(true)}>
              Raise RFQ{chosen.length > 0 ? ` (${chosen.length})` : ''}
            </Button>
          </span>
        ) : null}
      </div>
      {projectIds.length > 1 ? <Alert className="mb-3" type="warning" showIcon title="An RFQ or purchase order covers one project. Choose lines of a single project." /> : null}
      <Table<OpenLine>
        rowKey="indentLineId"
        className="lead-table"
        loading={loading}
        dataSource={rows}
        pagination={false}
        scroll={{ x: 1000 }}
        locale={{ emptyText: 'Nothing to buy. Accept an approved indent first.' }}
        {...(manage
          ? {
              rowSelection: {
                selectedRowKeys: selected,
                onChange: (keys) => setSelected(keys as string[]),
                getCheckboxProps: (row: OpenLine) => ({ disabled: row.onRfq !== null }),
              },
            }
          : {})}
        columns={[
          {
            title: 'Item',
            key: 'item',
            render: (_v, row) => (
              <span className="client-text">
                <strong>
                  {row.material?.code} · {row.description}
                </strong>
                <span>
                  {row.project?.code} · {row.indent.code} · needed by {formatDisplayDate(row.indent.requiredBy)}
                </span>
              </span>
            ),
          },
          { title: 'Approved', key: 'qty', width: 110, align: 'right', render: (_v, row) => `${qty(row.quantity)} ${row.uom}` },
          { title: 'Ordered', key: 'ordered', width: 100, align: 'right', render: (_v, row) => qty(row.ordered) },
          { title: 'To order', key: 'balance', width: 110, align: 'right', render: (_v, row) => <strong>{qty(row.balance)}</strong> },
          { title: 'BOQ rate', key: 'rate', width: 110, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.rate)}</span> },
          {
            title: 'RFQ',
            key: 'rfq',
            width: 170,
            render: (_v, row) =>
              row.onRfq ? (
                <button type="button" className="link-button" onClick={() => navigate(`/procurement/rfqs/${row.onRfq!.id}`)}>
                  On {row.onRfq.code}
                </button>
              ) : (
                <span className="text-slate-400">Not yet</span>
              ),
          },
        ]}
      />
      <RfqDialog open={open} lines={chosen} onClose={() => setOpen(false)} onCreated={(id) => {
        onChanged();
        navigate(`/procurement/rfqs/${id}`);
      }} />
    </>
  );
}

function RfqDialog({ open, lines, onClose, onCreated }: { open: boolean; lines: OpenLine[]; onClose: () => void; onCreated: (id: string) => void }) {
  const [form] = Form.useForm<{ title: string; dueDate: string; vendorIds: string[]; notes?: string }>();
  const [vendors, setVendors] = useState<VendorView[]>([]);
  const [busy, setBusy] = useState(false);
  const project = lines[0]?.project;

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({ dueDate: addDaysIso(todayIso(), 5), title: `${lines.map((line) => line.description).slice(0, 2).join(', ')}${lines.length > 2 ? '…' : ''}`.slice(0, 200) });
    void fetchVendors({ selectable: true, pageSize: 100 })
      .then((result) => setVendors(result.vendors))
      .catch(() => undefined);
  }, [open]);

  return (
    <Modal
      open={open}
      title={`Raise RFQ · ${project?.code ?? ''}`}
      okText="Issue RFQ"
      confirmLoading={busy}
      width={640}
      destroyOnHidden
      onCancel={onClose}
      onOk={() => {
        void form.validateFields().then(async (values) => {
          if (!project) return;
          setBusy(true);
          try {
            const created = await createRfq({
              projectId: project.id,
              title: values.title,
              dueDate: values.dueDate,
              notes: values.notes?.trim() || null,
              indentLineIds: lines.map((line) => line.indentLineId),
              vendorIds: values.vendorIds,
            });
            void message.success(`${created.rfq.code} issued to ${created.vendors.length} vendor${created.vendors.length === 1 ? '' : 's'}.`);
            onClose();
            onCreated(created.rfq.id);
          } catch (reason) {
            void message.error(readApiError(reason, 'Unable to issue the RFQ.'));
          } finally {
            setBusy(false);
          }
        });
      }}
    >
      <ul className="mb-4 space-y-1 text-sm">
        {lines.map((line) => (
          <li key={line.indentLineId}>
            <strong>
              {qty(line.balance)} {line.uom}
            </strong>{' '}
            {line.description} <span className="text-slate-500">({line.indent.code})</span>
          </li>
        ))}
      </ul>
      <Form form={form} layout="vertical" requiredMark="optional">
        <Form.Item name="title" label="Title" rules={[{ required: true, min: 3, message: 'Give the RFQ a title.' }]}>
          <Input maxLength={200} />
        </Form.Item>
        <div className="grid gap-x-3 md:grid-cols-[1fr_2fr]">
          <Form.Item name="dueDate" label="Quotes due by" rules={[{ required: true }]}>
            <Input type="date" min={todayIso()} />
          </Form.Item>
          <Form.Item name="vendorIds" label="Vendors (approved only)" rules={[{ required: true, message: 'Invite at least one vendor.' }]}>
            <Select
              mode="multiple"
              optionFilterProp="label"
              placeholder="Choose vendors"
              options={vendors.map((vendor) => ({ value: vendor.id, label: `${vendor.code} · ${vendor.tradeName ?? vendor.legalName}` }))}
            />
          </Form.Item>
        </div>
        <Form.Item name="notes" label="Notes to vendors">
          <Input.TextArea rows={2} maxLength={2000} placeholder="Specifications, delivery conditions…" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

function usePaged<T>(load: (page: number, status: string | undefined) => Promise<{ rows: T[]; total: number }>, version: number) {
  const [rows, setRows] = useState<T[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    void load(page, status)
      .then((result) => {
        if (active) {
          setRows(result.rows);
          setTotal(result.total);
        }
      })
      .catch(() => undefined)
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [page, status, version]);
  return { rows, total, page, setPage, status, setStatus, loading };
}

function RfqsTab({ version }: { version: number }) {
  const navigate = useNavigate();
  const list = usePaged<RfqListItem>(
    (page, status) =>
      fetchRfqs({ page, pageSize: 20, ...(status ? { status } : {}) }).then((result) => ({ rows: result.rfqs, total: result.total })),
    version,
  );
  return (
    <>
      <div className="lead-filters lead-filters-2">
        <Select
          allowClear
          placeholder="All RFQ statuses"
          value={list.status as RfqStatus | undefined}
          onChange={(value?: RfqStatus) => {
            list.setStatus(value);
            list.setPage(1);
          }}
          options={RFQ_STATUSES.map((value) => ({ value, label: RFQ_STATUS_LABELS[value] }))}
        />
      </div>
      <Table<RfqListItem>
        rowKey="id"
        className="lead-table"
        loading={list.loading}
        dataSource={list.rows}
        scroll={{ x: 900 }}
        onRow={(row) => ({ onClick: () => navigate(`/procurement/rfqs/${row.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: list.page, pageSize: 20, total: list.total, onChange: list.setPage, showTotal: (value) => `${value} RFQs` }}
        locale={{ emptyText: 'No RFQs yet. Raise one from "To buy".' }}
        columns={[
          {
            title: 'RFQ',
            key: 'code',
            width: 200,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.code}</button>
                <span className="lead-sub">{row.project?.code}</span>
              </span>
            ),
          },
          { title: 'Title', dataIndex: 'title', key: 'title', ellipsis: true },
          { title: 'Lines', dataIndex: 'lineCount', key: 'lines', width: 70, align: 'right' },
          { title: 'Quotes', key: 'quotes', width: 100, render: (_v, row) => `${row.quoted} of ${row.invited}` },
          { title: 'Due', key: 'due', width: 120, render: (_v, row) => formatDisplayDate(row.dueDate) },
          { title: 'Status', key: 'status', width: 150, render: (_v, row) => <RfqStatusPill status={row.status} /> },
        ]}
      />
    </>
  );
}

function PosTab({ version }: { version: number }) {
  const navigate = useNavigate();
  const list = usePaged<PoListItem>(
    (page, status) =>
      fetchPurchaseOrders({ page, pageSize: 20, ...(status ? { status } : {}) }).then((result) => ({ rows: result.purchaseOrders, total: result.total })),
    version,
  );
  const options = useMemo(() => PO_STATUSES.map((value) => ({ value, label: PO_STATUS_LABELS[value] })), []);
  return (
    <>
      <div className="lead-filters lead-filters-2">
        <Select
          allowClear
          placeholder="All PO statuses"
          value={list.status as PoStatus | undefined}
          onChange={(value?: PoStatus) => {
            list.setStatus(value);
            list.setPage(1);
          }}
          options={options}
        />
      </div>
      <Table<PoListItem>
        rowKey="id"
        className="lead-table"
        loading={list.loading}
        dataSource={list.rows}
        scroll={{ x: 1000 }}
        onRow={(row) => ({ onClick: () => navigate(`/procurement/purchase-orders/${row.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: list.page, pageSize: 20, total: list.total, onChange: list.setPage, showTotal: (value) => `${value} purchase orders` }}
        locale={{ emptyText: 'No purchase orders yet. Award an RFQ or create one.' }}
        columns={[
          {
            title: 'PO',
            key: 'code',
            width: 210,
            render: (_v, row) => (
              <span className="lead-code">
                <button type="button">{row.displayCode}</button>
                <span className="lead-sub">{row.project?.code}</span>
              </span>
            ),
          },
          { title: 'Vendor', key: 'vendor', ellipsis: true, render: (_v, row) => row.vendor?.name ?? '—' },
          { title: 'Delivery', key: 'date', width: 120, render: (_v, row) => formatDisplayDate(row.deliveryDate) },
          { title: 'Value', key: 'total', width: 130, align: 'right', render: (_v, row) => <span className="money">{formatInrWhole(row.total)}</span> },
          {
            title: 'Status',
            key: 'status',
            width: 200,
            render: (_v, row) => (
              <span className="flex flex-col gap-1">
                <PoStatusPill status={row.status} />
                {row.waitingFor ? <span className="text-xs text-slate-500">Waiting for {row.waitingFor}</span> : null}
              </span>
            ),
          },
        ]}
      />
    </>
  );
}
